// Invoice-store tests — isolated temp data dir (config reads env at import).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nexora-store-'));
process.env.NEXORA_DATA_DIR = dir;

const { createInvoice, getInvoice, listInvoices, updateInvoice, pushEvent } =
  await import('../lib/store.js');

const RECIPIENT = '2rxgZQQ8FJhyjkfZiVBFDSd7d3ACCazrjqv2iM5FijsS';

test('createInvoice persists to invoices.json (atomic write, no temp leftover)', () => {
  const inv = createInvoice({
    tokenMint: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v',
    amountRaw: '1000000',
    amountTokens: '1',
    recipientWallet: RECIPIENT,
  });
  assert.match(inv.id, /^inv_/);
  assert.equal(inv.status, 'draft');
  const f = path.join(dir, 'invoices.json');
  assert.ok(fs.existsSync(f), 'invoices.json written');
  const arr = JSON.parse(fs.readFileSync(f, 'utf8'));
  assert.equal(arr.length, 1);
  assert.equal(arr[0].id, inv.id);
  assert.ok(!fs.existsSync(f + '.tmp'), 'no leftover temp file');
});

test('updateInvoice + pushEvent update state and the persisted file', () => {
  const inv = listInvoices()[0];
  updateInvoice(inv.id, { status: 'created', mhTransferId: 2166 });
  pushEvent(inv.id, 'transfer.created', { id: 2166 });
  const reloaded = getInvoice(inv.id);
  assert.equal(reloaded.status, 'created');
  assert.equal(reloaded.mhTransferId, 2166);
  assert.equal(reloaded.events.length, 1);
  const arr = JSON.parse(fs.readFileSync(path.join(dir, 'invoices.json'), 'utf8'));
  assert.equal(arr[0].events.length, 1);
  assert.equal(arr[0].mhTransferId, 2166);
});

test('getInvoice returns null for unknown ids; updateInvoice/pushEvent are no-ops', () => {
  assert.equal(getInvoice('inv_nope'), null);
  assert.equal(updateInvoice('inv_nope', { status: 'x' }), null);
  assert.equal(pushEvent('inv_nope', 'e'), null);
});
