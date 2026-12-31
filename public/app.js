// Nexora Pay frontend — talks to the local API in server.js
const TOKENS = {
  USDC: { mint: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v', decimals: 6 },
  USDT: { mint: 'Es9vMFrzaCERmJfrF4H2FYD4KCoNkY1kvMc7Wjj3UjBq', decimals: 6 },
  SOL: { mint: 'So11111111111111111111111111111111111111112', decimals: 9 },
};

let currentInvoiceId = null;
let pollTimer = null;

const $ = (id) => document.getElementById(id);

function setStatus(text, cls) {
  const el = $('topStatus');
  el.textContent = text;
  el.className = 'top-status' + (cls ? ' ' + cls : '');
}

function addEvent(text, cls) {
  const li = document.createElement('li');
  if (cls) li.className = cls;
  li.textContent = new Date().toLocaleTimeString() + ' — ' + text;
  $('eventLog').prepend(li);
}

function renderEvents(inv) {
  const log = $('eventLog');
  log.innerHTML = '';
  const rev = [...(inv.events || [])].reverse();
  for (const ev of rev) {
    const li = document.createElement('li');
    const t = ev.at ? new Date(ev.at).toLocaleTimeString() : '';
    let detail = '';
    if (typeof ev.detail === 'string') detail = ' — ' + ev.detail;
    else if (ev.detail && ev.detail.message) detail = ' — ' + ev.detail.message;
    li.textContent = `${t} · ${ev.event}${detail}`;
    log.appendChild(li);
  }
}

function renderInvoice(inv) {
  if (!inv) return;
  $('invoiceStatus').textContent =
    `${inv.id} · ${inv.amountTokens ?? '?'} ${inv.tokenSymbol || ''}` +
    ` · status: ${inv.status}` +
    (inv.mhTransferId ? ` · MH transfer #${inv.mhTransferId}` : '');
  renderEvents(inv);
}

async function api(path, body) {
  const opt = body
    ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }
    : {};
  const r = await fetch(path, opt);
  const json = await r.json().catch(() => ({}));
  return { status: r.status, json };
}

async function pollStatus() {
  if (!currentInvoiceId) return;
  try {
    const { json } = await api(`/api/invoices/${currentInvoiceId}`);
    if (json.invoice) renderInvoice(json.invoice);
    const s = (json.invoice && json.invoice.status) || '';
    if (['completed', 'failed', 'expired', 'refunded'].includes(s) && pollTimer) {
      clearInterval(pollTimer);
      pollTimer = null;
    }
  } catch {
    /* server briefly unavailable — keep polling */
  }
}

function startPolling() {
  if (pollTimer) return;
  pollTimer = setInterval(pollStatus, 4000);
  pollStatus();
}

async function init() {
  try {
    const { json: h } = await api('/health');
    if (h.ok) {
      setStatus(`${h.env || 'local'}${h.demo ? ' · demo' : ''}`, h.demo ? 'demo' : 'ok');
      $('envBadge').textContent = `env: ${h.env || 'local'} · wallet: ${h.wallet || '—'}`;
    } else throw new Error('health not ok');
  } catch {
    setStatus('offline', 'err');
  }
}

$('invoiceForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const fd = new FormData(e.target);
  const tokKey = fd.get('token') || 'USDC';
  const tok = TOKENS[tokKey];
  const amount = Number(fd.get('amount'));
  const recipient = (fd.get('recipient') || '').trim();
  if (!amount || amount <= 0) { addEvent('Enter a valid amount', 'err'); return; }
  if (!recipient) { addEvent('Recipient wallet is required', 'err'); return; }
  const amountRaw = String(Math.round(amount * 10 ** tok.decimals));

  $('createBtn').disabled = true;
  addEvent(`Creating payment: ${amount} ${tokKey} → ${recipient}`);

  // fee estimate (non-fatal)
  try {
    const { json: est } = await api('/api/estimate', {
      tokenMint: tok.mint, amountRaw, tokenDecimals: tok.decimals,
    });
    const box = $('estimateBox');
    if (est && est.usdEquivalent !== undefined) {
      box.classList.remove('hidden');
      box.textContent = `Fee estimate: ${est.usdEquivalent} USD (${est.percentFeeBps ?? '?'} bps)` +
        (est.simulated ? ' · simulated' : '');
    } else if (est && est.error) {
      addEvent('Estimate: ' + est.error, 'warn');
    }
  } catch { /* non-fatal */ }

  const { status, json } = await api('/api/invoices', {
    tokenMint: tok.mint,
    amountRaw,
    amountTokens: String(amount),
    tokenDecimals: tok.decimals,
    tokenSymbol: tokKey,
    recipientWallet: recipient,
    note: (fd.get('note') || '').trim() || undefined,
  });

  if (status === 201 && json.invoice) {
    currentInvoiceId = json.invoice.id;
    addEvent(`Payment created: ${currentInvoiceId}`, 'ok');
    $('fundBtn').disabled = false;
    renderInvoice(json.invoice);
    startPolling();
  } else {
    addEvent(`Create failed (${status}): ${json.error || 'unknown'}`, 'err');
  }
  $('createBtn').disabled = false;
});

$('fundBtn').addEventListener('click', async () => {
  if (!currentInvoiceId) return;
  $('fundBtn').disabled = true;
  addEvent('Funding: prepare → sign → broadcast → confirm…');
  // api() only sends POST when a body is present — pass {} so fund is POST
  // (server.js gates the fund route on method === 'POST'; a bare call would GET → 404).
  const { status, json } = await api(`/api/invoices/${currentInvoiceId}/fund`, {});
  if (status === 200) {
    addEvent('Funding submitted — MultiHopper is driving the transfer', 'ok');
    if (json.invoice) renderInvoice(json.invoice);
    startPolling();
  } else {
    addEvent(`Fund failed (${status}): ${json.error || 'unknown'}`, 'err');
    $('fundBtn').disabled = false;
  }
});

init();
