// MultiHopper REST API client (per official API docs in mh_api_docs.txt).
import config from './config.js';

class MhError extends Error {
  constructor(status, body, url) {
    let msg;
    const err = body && body.error;
    if (typeof err === 'string') msg = err;
    else if (err && err.message) msg = `${err.code ? err.code + ': ' : ''}${err.message}`;
    else if (body && body.message) msg = body.message;
    else msg = `MultiHopper HTTP ${status}`;
    super(msg);
    this.status = status;
    this.body = body;
    this.url = url;
  }
}

async function request(method, url, body, apiKey = config.mhApiKey, headers = {}) {
  const h = {
    'content-type': 'application/json',
    accept: 'application/json',
    ...headers,
  };
  if (apiKey) h['x-api-key'] = apiKey;
  let res;
  let lastErr = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      res = await fetch(url, {
        method,
        headers: h,
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      // Retry once on rate-limit / transient gateway errors (429/5xx).
      if (attempt === 0 && [429, 502, 503, 504].includes(res.status)) {
        await new Promise((r) => setTimeout(r, 750));
        continue;
      }
      lastErr = null;
      break;
    } catch (e) {
      lastErr = e;
      if (attempt === 0) await new Promise((r) => setTimeout(r, 750));
    }
  }
  if (lastErr) {
    throw new Error(`MultiHopper fetch failed: ${lastErr.message} (${url})`);
  }
  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = { raw: text };
  }
  if (!res.ok) throw new MhError(res.status, json, url);
  return json;
}

const api = {
  idemKey(prefix) {
    return (prefix || 'mh') + '_' + Date.now().toString(36) + Math.random().toString(36).replace(/[^a-z0-9]/g, '').slice(0, 8);
  },

  /** POST /transfers/estimate — fee quote, no state created.
   *  tokenPriceUsd: optional USD-price override (MH_010 when the mint has no
   *  resolvable price pool, e.g. devnet USDC; API documents this override). */
  estimate({ tokenMint, amountRaw, tokenDecimals, hops, tokenPriceUsd }) {
    return request('POST', `${config.mhBaseUrl}/transfers/estimate`, {
      tokenMint,
      amountRaw: String(amountRaw),
      ...(tokenDecimals !== undefined ? { tokenDecimals } : {}),
      ...(hops !== undefined ? { hops } : {}),
      ...(tokenPriceUsd !== undefined && tokenPriceUsd !== null && tokenPriceUsd !== ''
        ? { tokenPriceUsd }
        : {}),
    });
  },

  /** POST /transfers — create transfer (idempotent on externalId).
   *  tokenPriceUsd: optional USD-price override (same MH_010 case as estimate). */
  create({
    tokenMint,
    amountRaw,
    amountTokens,
    tokenDecimals,
    tokenSymbol,
    sourceOwner,
    recipientWallet,
    hops,
    arrivalSeconds,
    externalId,
    tokenPriceUsd,
  }) {
    return request('POST', `${config.mhBaseUrl}/transfers`, {
      tokenMint,
      amountRaw: String(amountRaw),
      amountTokens: String(amountTokens),
      ...(tokenDecimals !== undefined ? { tokenDecimals } : {}),
      ...(tokenSymbol ? { tokenSymbol } : {}),
      sourceOwner,
      recipientWallet,
      ...(hops !== undefined ? { hops } : {}),
      ...(arrivalSeconds !== undefined ? { arrivalSeconds } : {}),
      ...(externalId ? { externalId } : {}),
      ...(tokenPriceUsd !== undefined && tokenPriceUsd !== null && tokenPriceUsd !== ''
        ? { tokenPriceUsd }
        : {}),
    }, config.mhApiKey, {
      'Idempotency-Key': (externalId && /^[a-zA-Z0-9._-]{8,64}$/.test(externalId)) ? externalId : this.idemKey('transfer'),
    });
  },

  /** POST /transfers/:id/prepare — unsigned txs to sign+broadcast (resumable). */
  prepare(transferId) {
    return request('POST', `${config.mhBaseUrl}/transfers/${transferId}/prepare`, {}, config.mhApiKey, {
      'Idempotency-Key': this.idemKey('prepare'),
    });
  },

  /** POST /transfers/:id/confirm-broadcast — record signatures (resumable). */
  confirmBroadcast(transferId, { routeInitSignatures = [], keeperFundingSignature = null, orchestratorInitSignature = null, sessionInitSignatures = [] } = {}) {
    const body = { routeInitSignatures };
    if (keeperFundingSignature) body.keeperFundingSignature = keeperFundingSignature;
    if (orchestratorInitSignature) body.orchestratorInitSignature = orchestratorInitSignature;
    if (sessionInitSignatures.length) body.sessionInitSignatures = sessionInitSignatures;
    return request('POST', `${config.mhBaseUrl}/transfers/${transferId}/confirm-broadcast`, body, config.mhApiKey, {
      'Idempotency-Key': this.idemKey('confirm'),
    });
  },

  /** GET /transfers/:id */
  get(transferId) {
    return request('GET', `${config.mhBaseUrl}/transfers/${transferId}`);
  },

  /** GET /transfers/by-external/:externalId */
  getByExternal(externalId) {
    return request('GET', `${config.mhBaseUrl}/transfers/by-external/${encodeURIComponent(externalId)}`);
  },

  /** GET /transfers — list */
  list(query = {}) {
    const qs = new URLSearchParams(query).toString();
    return request('GET', `${config.mhBaseUrl}/transfers${qs ? `?${qs}` : ''}`);
  },

  /** POST /webhooks — register endpoint, returns HMAC signing secret. */
  registerWebhook(url, description = 'Nexora Pay lifecycle events', idempotencyKey) {
    const key = idempotencyKey || 'nexora_wh_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
    return request('POST', `${config.mhBaseUrl}/webhooks`, { url, description }, config.mhApiKey, {
      'Idempotency-Key': key,
    });
  },

  /** GET /webhooks */
  listWebhooks() {
    return request('GET', `${config.mhBaseUrl}/webhooks`);
  },

  /** DELETE /webhooks/:endpointId */
  deleteWebhook(endpointId) {
    return request('DELETE', `${config.mhBaseUrl}/webhooks/${endpointId}`);
  },

  /** GET /usage */
  usage() {
    return request('GET', `${config.mhBaseUrl}/usage`);
  },
};

export { api as mh, MhError };
