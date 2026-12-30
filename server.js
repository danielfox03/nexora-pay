// Nexora Pay — stablecoin payments & invoicing on MultiHopper.
// Zero-framework HTTP server (Node ESM). See README.md.
import http from 'node:http';
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import config from './lib/config.js';
import { mh } from './lib/mh.js';
import { loadWallet, walletAddress } from './lib/wallet.js';
import { runTransferFlow, runDemoFlow } from './lib/flow.js';
import { verifyWebhookSignature } from './lib/webhook.js';
import { load, createInvoice, getInvoice, listInvoices, updateInvoice, pushEvent } from './lib/store.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const publicDir = path.join(__dirname, 'public');

// Known stablecoin mints → USD price override for fee estimation.
// MultiHopper returns MH_010 when a mint has no resolvable price pool
// (e.g. devnet USDC); the API documents `tokenPriceUsd` as the override.
const STABLE_PRICE_USD = {
  EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v: 1, // USDC
  Es9vMFrzaCERmJfrF4H2FYD4KCoNkY1kvMc7Wjj3UjBq: 1, // USDT
};
const priceOverrideFor = (mint, explicit) =>
  explicit ?? STABLE_PRICE_USD[mint];

// Input validation helpers (reject garbage before it reaches MultiHopper).
const isRawAmount = (v) => /^\d{1,30}$/.test(String(v ?? ''));
const isSolanaAddr = (v) => /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(String(v ?? ''));

load();

// ---------- helpers ----------
function json(res, code, obj) {
  const body = JSON.stringify(obj, null, 2);
  res.writeHead(code, { 'content-type': 'application/json', 'access-control-allow-origin': '*' });
  res.end(body);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let data = '';
    let size = 0;
    req.on('data', (c) => {
      size += c.length;
      if (size > 1e6) {
        reject(new Error('body too large'));
        req.destroy();
        return;
      }
      data += c;
    });
    req.on('end', () => resolve(data));
    req.on('error', reject);
  });
}

async function readJson(req) {
  const raw = await readBody(req);
  if (!raw) return {};
  try {
    return JSON.parse(raw);
  } catch {
    throw new Error('invalid JSON body');
  }
}

// ---------- webhook HMAC (per official MultiHopper docs) ----------
// verifyWebhookSignature lives in lib/webhook.js (unit-tested).

// ---------- demo lifecycle simulator ----------
const hopTokens = ['USDC', 'USDT', 'SOL'];
function simulateLifecycle(inv) {
  const log = (msg) => console.log(`[demo] ${msg}`);
  (async () => {
    const steps = [
      ['transfer.deposit_confirmed', 'deposit confirmed (simulated)', 600],
      ['transfer.processing', 'route processing started', 900],
      ['transfer.hop_complete', `hop 1/${3} complete`, 1200],
      ['transfer.hop_complete', `hop 2/${3} complete`, 1200],
      ['transfer.hop_complete', `hop 3/${3} complete`, 1200],
      ['transfer.completed', 'recipient received funds (simulated)', 800],
    ];
    for (const [event, detail, ms] of steps) {
      await new Promise((r) => setTimeout(r, ms));
      pushEvent(inv.id, event, detail);
      if (event === 'transfer.completed') {
        updateInvoice(inv.id, { status: 'completed' });
      } else if (event === 'transfer.processing') {
        updateInvoice(inv.id, { status: 'processing' });
      }
    }
    log(`invoice ${inv.id} demo lifecycle complete`);
  })().catch((e) => {
    pushEvent(inv.id, 'internal.error', e.message);
    updateInvoice(inv.id, { status: 'failed' });
  });
}

// ---------- routes ----------
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  const p = url.pathname;
  const method = req.method;

  try {
    // CORS preflight
    if (method === 'OPTIONS') {
      res.writeHead(204, {
        'access-control-allow-origin': '*',
        'access-control-allow-methods': 'GET,POST,OPTIONS',
        'access-control-allow-headers': 'content-type,x-multihopper-signature',
      });
      res.end();
      return;
    }

    // --- health ---
    if (method === 'GET' && (p === '/health' || p === '/api/health')) {
      const addr = await walletAddress().catch(() => null);
      return json(res, 200, {
        ok: true,
        service: 'nexora-pay',
        env: config.mhEnv,
        demo: config.demo,
        mhBaseUrl: config.mhBaseUrl || null,
        wallet: addr,
        time: new Date().toISOString(),
      });
    }

    // --- config (safe subset) ---
    if (method === 'GET' && p === '/api/config') {
      const addr = await walletAddress().catch(() => null);
      return json(res, 200, {
        env: config.mhEnv,
        demo: config.demo,
        wallet: addr,
        rewardsWallet: config.mhRewardsWallet || null,
        integrationId: config.mhIntegrationId || null,
      });
    }

    // --- estimate ---
    if (method === 'POST' && p === '/api/estimate') {
      const b = await readJson(req);
      if (!b.tokenMint || !b.amountRaw) return json(res, 400, { error: 'tokenMint and amountRaw are required' });
      if (!isRawAmount(b.amountRaw)) return json(res, 400, { error: 'amountRaw must be an integer (raw token units)' });
      if (config.demo) {
        const amount = Number(b.amountRaw) / Math.pow(10, Number(b.tokenDecimals ?? 6));
        const feeUsd = Math.max(0.35, amount * 0.0005);
        return json(res, 200, {
          simulated: true,
          tier: 'standard',
          percentFeeBps: 5,
          usdEquivalent: Number(feeUsd.toFixed(2)),
          isTestMode: true,
        });
      }
      const est = await mh.estimate({
        tokenMint: b.tokenMint,
        amountRaw: b.amountRaw,
        tokenDecimals: b.tokenDecimals,
        hops: b.hops,
        tokenPriceUsd: priceOverrideFor(b.tokenMint, b.tokenPriceUsd),
      });
      return json(res, 200, est);
    }

    // --- create invoice (+ MultiHopper transfer) ---
    if (method === 'POST' && p === '/api/invoices') {
      const b = await readJson(req);
      const need = ['tokenMint', 'amountRaw', 'amountTokens', 'recipientWallet'];
      const missing = need.filter((k) => !b[k]);
      if (missing.length) return json(res, 400, { error: 'missing fields: ' + missing.join(', ') });
      if (!isRawAmount(b.amountRaw)) return json(res, 400, { error: 'amountRaw must be an integer (raw token units)' });
      if (!isSolanaAddr(b.recipientWallet)) return json(res, 400, { error: 'recipientWallet is not a valid base58 Solana address' });

      const wallet = config.demo ? null : await loadWallet();
      const sourceOwner = b.sourceOwner || (wallet ? wallet.publicKey.toString() : config.walletPub);
      if (!sourceOwner) return json(res, 400, { error: 'no sourceOwner and no wallet configured' });
      if (!isSolanaAddr(sourceOwner)) return json(res, 400, { error: 'sourceOwner is not a valid base58 Solana address' });

      const inv = createInvoice({
        tokenMint: b.tokenMint,
        amountRaw: String(b.amountRaw),
        amountTokens: String(b.amountTokens),
        tokenDecimals: b.tokenDecimals ?? null,
        tokenSymbol: b.tokenSymbol || null,
        recipientWallet: b.recipientWallet,
        sourceOwner,
        note: b.note || null,
      });

      let transfer = null;
      let estimate = null;
      if (config.demo) {
        updateInvoice(inv.id, { status: 'created', demo: true });
        pushEvent(inv.id, 'nexora.invoice_created', 'demo invoice created');
      } else {
        pushEvent(inv.id, 'nexora.quoting', 'requesting fee estimate');
        try {
          estimate = await mh.estimate({
            tokenMint: b.tokenMint,
            amountRaw: b.amountRaw,
            tokenDecimals: b.tokenDecimals,
            hops: b.hops,
            tokenPriceUsd: priceOverrideFor(b.tokenMint, b.tokenPriceUsd),
          });
          pushEvent(inv.id, 'nexora.quote', estimate);
        } catch (e) {
          pushEvent(inv.id, 'nexora.quote_error', e.message);
        }
        pushEvent(inv.id, 'nexora.creating_transfer', 'creating MultiHopper transfer');
        try {
          transfer = await mh.create({
            tokenMint: b.tokenMint,
            amountRaw: b.amountRaw,
            amountTokens: b.amountTokens,
            tokenDecimals: b.tokenDecimals,
            tokenSymbol: b.tokenSymbol,
            sourceOwner,
            recipientWallet: b.recipientWallet,
            hops: b.hops,
            arrivalSeconds: b.arrivalSeconds,
            externalId: inv.id,
            tokenPriceUsd: priceOverrideFor(b.tokenMint, b.tokenPriceUsd),
          });
          pushEvent(inv.id, 'transfer.created', transfer);
        } catch (e) {
          pushEvent(inv.id, 'nexora.create_error', e.message);
          updateInvoice(inv.id, { status: 'failed' });
          return json(res, 502, { error: 'MultiHopper create failed', detail: e.message, invoice: inv });
        }
        updateInvoice(inv.id, {
          status: 'created',
          mhTransferId: transfer.id,
          mhStatus: transfer.status,
          estimate,
        });
      }

      return json(res, 201, { invoice: inv });
    }

    // --- fund (prepare + sign + broadcast + confirm) ---
    const mFund = p.match(/^\/api\/invoices\/([^/]+)\/fund$/);
    if (method === 'POST' && mFund) {
      const inv = getInvoice(mFund[1]);
      if (!inv) return json(res, 404, { error: 'invoice not found' });
      // 'funding' is rejected too: two concurrent /fund calls would otherwise
      // both pass the check below and double-broadcast the same transfer.
      if (['funded', 'processing', 'completed', 'funding'].includes(inv.status)) {
        return json(res, 409, { error: 'invoice already ' + inv.status });
      }
      // Capture BEFORE updateInvoice: it mutates the same live object.
      const prevStatus = inv.status;
      updateInvoice(inv.id, { status: 'funding' });

      if (config.demo) {
        pushEvent(inv.id, 'nexora.funding', 'demo mode — simulating signing & broadcast');
        const out = await runDemoFlow({ log: (m) => console.log(m) });
        pushEvent(inv.id, 'nexora.funded', out);
        updateInvoice(inv.id, { status: 'funded', flow: out });
        simulateLifecycle(inv);
        return json(res, 200, { invoice: getInvoice(inv.id), flow: out });
      }

      const wallet = await loadWallet();
      if (!wallet) {
        updateInvoice(inv.id, { status: prevStatus });
        return json(res, 500, { error: 'no wallet configured (NEXORA_WALLET_SECRET_B58)' });
      }
      if (!inv.mhTransferId) {
        updateInvoice(inv.id, { status: prevStatus });
        return json(res, 409, { error: 'invoice has no MultiHopper transfer id' });
      }

      const log = (m) => {
        console.log(m);
        pushEvent(inv.id, 'nexora.flow', m);
      };
      try {
        const out = await runTransferFlow({ transferId: inv.mhTransferId, keypair: wallet, log });
        pushEvent(inv.id, 'nexora.funded', out);
        updateInvoice(inv.id, { status: 'funded', flow: out });
        return json(res, 200, { invoice: getInvoice(inv.id), flow: out });
      } catch (e) {
        // Roll back so the invoice stays retryable instead of stuck in
        // 'funding' forever (a failed broadcast must not lock the record).
        const msg = String((e && e.message) || e);
        pushEvent(inv.id, 'nexora.fund_failed', msg.slice(0, 500));
        updateInvoice(inv.id, { status: prevStatus });
        console.error('[fund] failed for', inv.id + ':', msg);
        return json(res, 502, { error: 'fund flow failed: ' + msg.slice(0, 500) });
      }
    }

    // --- list invoices ---
    if (method === 'GET' && p === '/api/invoices') {
      return json(res, 200, { invoices: listInvoices() });
    }

    // --- get invoice ---
    const mGet = p.match(/^\/api\/invoices\/([^/]+)$/);
    if (method === 'GET' && mGet) {
      const inv = getInvoice(mGet[1]);
      if (!inv) return json(res, 404, { error: 'invoice not found' });
      // enrich with live MultiHopper status when we have a transfer id
      if (!config.demo && inv.mhTransferId) {
        try {
          const t = await mh.get(inv.mhTransferId);
          if (t && t.status && t.status !== inv.mhStatus) {
            updateInvoice(inv.id, { mhStatus: t.status, mhTransfer: t });
          }
          return json(res, 200, { invoice: inv, mhTransfer: t });
        } catch (e) {
          return json(res, 200, { invoice: inv, mhTransfer: null, mhError: e.message });
        }
      }
      return json(res, 200, { invoice: inv });
    }

    // --- webhook receiver ---
    if (method === 'POST' && p === '/api/webhook') {
      const raw = await readBody(req);
      const headerSig = req.headers['x-multihopper-signature'];
      const secret = config.webhookSecret;
      let verified = null;
      if (secret) {
        verified = verifyWebhookSignature(raw, headerSig, secret);
        if (!verified) {
          // Never mutate invoice state on an unverified payload — otherwise
          // anyone who knows an invoice id could forge transfer.completed.
          console.warn('[webhook] rejected: bad or missing signature');
          return json(res, 401, { ok: false, error: 'invalid signature' });
        }
      } else {
        // No secret configured (local dev): accept, but say so in the log.
        console.warn('[webhook] NEXORA_WEBHOOK_SECRET not set — accepting unsigned payloads');
      }
      let payload = {};
      try {
        payload = raw ? JSON.parse(raw) : {};
      } catch {
        /* non-JSON payload */
      }
      const event = payload.event || payload.type || 'unknown';
      const extId = payload.externalId || payload.invoiceId;
      const mhId = payload.transferId || payload.id;
      console.log(`[webhook] event=${event} extId=${extId} mhId=${mhId} verified=${verified}`);

      // attach to invoice by externalId (we set externalId = invoice id at create)
      let inv = extId ? getInvoice(extId) : null;
      if (inv) {
        const statusMap = {
          'transfer.deposit_confirmed': 'processing',
          'transfer.processing': 'processing',
          'transfer.hop_complete': 'processing',
          'transfer.completed': 'completed',
          'transfer.failed': 'failed',
          'transfer.expired': 'expired',
          'transfer.refunded': 'refunded',
        };
        if (statusMap[event]) updateInvoice(inv.id, { status: statusMap[event], mhStatus: event });
        pushEvent(inv.id, event, payload);
      } else if (mhId !== undefined) {
        // scan invoices for matching mhTransferId
        for (const i of listInvoices()) {
          if (String(i.mhTransferId) === String(mhId)) {
            inv = i;
            pushEvent(inv.id, event, payload);
            break;
          }
        }
      }

      return json(res, 200, { ok: true, received: event, attachedTo: inv ? inv.id : null, verified });
    }

    // --- usage passthrough ---
    if (method === 'GET' && p === '/api/usage') {
      try {
        const u = await mh.usage();
        return json(res, 200, u);
      } catch (e) {
        return json(res, 502, { error: e.message });
      }
    }

    // --- static ---
    if (method === 'GET') {
      let rel = p === '/' ? '/index.html' : p;
      const fp = path.normalize(path.join(publicDir, rel));
      // Boundary-aware check: publicDir + separator, so a sibling like
      // "<publicDir>X" can never pass startsWith().
      const isFile = fp.startsWith(publicDir + path.sep) && existsSync(fp);
      if (isFile) {
        const ext = path.extname(fp).toLowerCase();
        const types = {
          '.html': 'text/html; charset=utf-8',
          '.js': 'text/javascript; charset=utf-8',
          '.css': 'text/css; charset=utf-8',
          '.json': 'application/json',
          '.svg': 'image/svg+xml',
          '.png': 'image/png',
          '.ico': 'image/x-icon',
        };
        res.writeHead(200, { 'content-type': types[ext] || 'application/octet-stream' });
        res.end(readFileSync(fp));
        return;
      }
    }

    return json(res, 404, { error: 'not found', path: p, method });
  } catch (e) {
    console.error('[server]', method, p, e);
    return json(res, 500, { error: e.message });
  }
});

server.listen(config.port, config.host, () => {
  console.log(`[nexora-pay] listening on http://${config.host}:${config.port} (env=${config.mhEnv} demo=${config.demo})`);
});
