// Nexora Pay transfer flow: prepare → sign → broadcast (ordered) → confirm-broadcast.
// Contract per official quickstart (mh_sample_full.txt) + endpoint cards (mh_api_docs.txt):
//   1. keeperFundingTx   (VersionedTransaction) — broadcast FIRST, then IMMEDIATELY
//      confirm-broadcast with keeperFundingSignature (else re-prepare may double-fund)
//   2. routeInitTxs      (VersionedTransaction[]) — in order
//   3. orchestratorInitTx(legacy Transaction) — partialSign
//   4. sessionInitTxs    (VersionedTransaction[])
//   5. final confirm-broadcast with all signatures
//   null/empty fields = already on-chain (resume); re-call /prepare after partial
//   broadcast to refresh blockhash.
import { Connection, VersionedTransaction, Transaction } from '@solana/web3.js';
import { toByteArray as b64decode } from 'base64-js';
import { mh } from './mh.js';
import config from './config.js';

const delay = (ms) => new Promise((r) => setTimeout(r, ms));

async function confirm(connection, sig) {
  const res = await connection.confirmTransaction(sig, 'confirmed');
  if (res && res.value && res.value.err) {
    throw new Error(`Tx ${sig} failed on-chain: ${JSON.stringify(res.value.err)}`);
  }
  return sig;
}

async function signBroadcastVersioned(connection, b64, keypair, log) {
  const vtx = VersionedTransaction.deserialize(Uint8Array.from(b64decode(b64)));
  await vtx.sign([keypair]);
  const sig = await connection.sendRawTransaction(vtx.serialize());
  log(`    broadcast ${sig.slice(0, 8)}…`);
  await confirm(connection, sig);
  log(`    confirmed ${sig.slice(0, 8)}…`);
  return sig;
}

async function signBroadcastLegacy(connection, b64, keypair, log) {
  const tx = Transaction.from(Uint8Array.from(b64decode(b64)));
  await tx.partialSign(keypair);
  const bytes = await tx.serialize({ requireAllSignatures: false, verifySignatures: false });
  const sig = await connection.sendRawTransaction(bytes);
  log(`    broadcast ${sig.slice(0, 8)}…`);
  await confirm(connection, sig);
  log(`    confirmed ${sig.slice(0, 8)}…`);
  return sig;
}

/**
 * Normalize a prepared-tx entry to a base64 string. The docs show tx entries
 * both as bare strings (quickstart) and as {base64} objects (endpoint card);
 * routeInitTxs and sessionInitTxs must accept both shapes. Exported for tests.
 */
export function txB64(entry) {
  return typeof entry === 'string' ? entry : (entry && entry.base64) || null;
}

/**
 * Extract prepared tx bundle — docs show it both top-level (quickstart) and nested
 * under preparedTxs (endpoint card). Support both. Exported for unit tests.
 */
export function extractPrepared(prepared) {
  const p = prepared && prepared.preparedTxs ? prepared.preparedTxs : prepared || {};
  return {
    keeperFundingTx: p.keeperFundingTx || null,
    routeInitTxs: Array.isArray(p.routeInitTxs) ? p.routeInitTxs : [],
    orchestratorInitTx: p.orchestratorInitTx || null,
    sessionInitTxs: Array.isArray(p.sessionInitTxs) ? p.sessionInitTxs : [],
    resume: (prepared && prepared.resume) || p.resume || null,
    recentBlockhash: (prepared && prepared.recentBlockhash) || p.recentBlockhash || null,
    lastValidBlockHeight: (prepared && prepared.lastValidBlockHeight) || p.lastValidBlockHeight || null,
  };
}

/**
 * Execute the full signing+broadcast flow for a transfer.
 * @param {object} args
 * @param {number} args.transferId
 * @param {import('@solana/web3.js').Keypair} args.keypair
 * @param {(msg:string)=>void} [args.log]
 * @returns {Promise<{signatures:object, resume:object|null, attempts:number}>}
 */
export async function runTransferFlow({ transferId, keypair, log = () => {} }) {
  const connection = new Connection(config.rpcUrl, 'confirmed');
  const attempts = [];
  let attempt = 0;

  while (true) {
    attempt += 1;
    log(`[flow] prepare attempt #${attempt} for transfer ${transferId}`);
    const prepared = await mh.prepare(transferId);
    const {
      keeperFundingTx,
      routeInitTxs,
      orchestratorInitTx,
      sessionInitTxs,
      resume,
    } = extractPrepared(prepared);

    const nothingToDo = resume && resume.nothingToDo === true;
    if (nothingToDo || (!keeperFundingTx && routeInitTxs.length === 0 && !orchestratorInitTx && sessionInitTxs.length === 0)) {
      log('[flow] nothing to do — deployment already on-chain');
      await mh.confirmBroadcast(transferId, {});
      return { signatures: { routeInitSignatures: [] }, resume, attempts: attempts.concat([{ attempt, skipped: true }]) };
    }

    const signatures = {
      keeperFundingSignature: null,
      routeInitSignatures: [],
      orchestratorInitSignature: null,
      sessionInitSignatures: [],
    };

    try {
      // 1. keeperFundingTx FIRST
      if (keeperFundingTx) {
        log('[flow] 1/5 keeperFundingTx');
        signatures.keeperFundingSignature = await signBroadcastVersioned(connection, keeperFundingTx, keypair, log);
        await mh.confirmBroadcast(transferId, { keeperFundingSignature: signatures.keeperFundingSignature });
        log('[flow] keeperFundingSignature recorded');
      }

      // 2. routeInitTxs in order (string or {base64} entry shapes)
      for (let i = 0; i < routeInitTxs.length; i++) {
        const b64 = txB64(routeInitTxs[i]);
        if (!b64) continue;
        log(`[flow] 2/5 routeInitTxs[${i}]`);
        signatures.routeInitSignatures.push(await signBroadcastVersioned(connection, b64, keypair, log));
      }

      // 3. orchestratorInitTx (legacy)
      if (orchestratorInitTx) {
        log('[flow] 3/5 orchestratorInitTx (legacy)');
        signatures.orchestratorInitSignature = await signBroadcastLegacy(connection, orchestratorInitTx, keypair, log);
      }

      // 4. sessionInitTxs (same entry shapes as routeInitTxs: string or {base64})
      for (let i = 0; i < sessionInitTxs.length; i++) {
        const b64 = txB64(sessionInitTxs[i]);
        if (!b64) continue;
        log(`[flow] 4/5 sessionInitTxs[${i}]`);
        signatures.sessionInitSignatures.push(await signBroadcastVersioned(connection, b64, keypair, log));
      }

      // 5. final confirm-broadcast
      log('[flow] 5/5 final confirm-broadcast');
      await mh.confirmBroadcast(transferId, {
        routeInitSignatures: signatures.routeInitSignatures,
        keeperFundingSignature: signatures.keeperFundingSignature,
        orchestratorInitSignature: signatures.orchestratorInitSignature,
        sessionInitSignatures: signatures.sessionInitSignatures,
      });
      log('[flow] DONE — transfer handed to MultiHopper');
      return { signatures, resume, attempts: attempts.concat([{ attempt, ok: true }]) };
    } catch (e) {
      // Resumable: record what we know, re-prepare to get fresh blockhash and
      // drop landed pieces. Limit attempts to avoid infinite loops.
      attempts.push({ attempt, error: e.message });
      if (attempt >= 3) throw e;
      log(`[flow] partial failure: ${e.message} — re-preparing`);
      // If we broadcast the funding tx, record it now before re-prepare
      // (otherwise re-prepare may double-fund the keeper).
      if (signatures.keeperFundingSignature) {
        try {
          await mh.confirmBroadcast(transferId, { keeperFundingSignature: signatures.keeperFundingSignature });
        } catch {
          /* best-effort; server may already know */
        }
      }
      await delay(1500);
    }
  }
}

/**
 * Demo-mode flow: simulate the lifecycle locally (no RPC, no MultiHopper calls).
 */
export async function runDemoFlow({ log = () => {} }) {
  const stages = [
    'keeperFunding (simulated)',
    'routeInit (simulated)',
    'orchestratorInit (simulated)',
    'sessionInit (simulated)',
    'confirm-broadcast (simulated)',
  ];
  const sig = () =>
    Array.from(crypto.getRandomValues(new Uint8Array(4)))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('')
      .repeat(8);
  const signatures = {
    keeperFundingSignature: sig(),
    routeInitSignatures: [sig()],
    orchestratorInitSignature: sig(),
    sessionInitSignatures: [sig()],
  };
  for (const s of stages) {
    log(`[demo] ${s}`);
    await delay(350);
  }
  return { signatures, resume: { nothingToDo: false, simulated: true }, attempts: [{ attempt: 1, ok: true, demo: true }] };
}
