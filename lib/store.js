// Invoice store — in-memory + JSON persistence (data/invoices.json).
import { readFileSync, writeFileSync, mkdirSync, existsSync, renameSync } from 'node:fs';
import path from 'node:path';
import config from './config.js';

let invoices = new Map();
let loaded = false;

function file() {
  return path.join(config.dataDir, 'invoices.json');
}

export function load() {
  if (loaded) return;
  loaded = true;
  if (existsSync(file())) {
    try {
      const arr = JSON.parse(readFileSync(file(), 'utf8'));
      for (const inv of arr) invoices.set(inv.id, inv);
    } catch (e) {
      console.warn('[store] failed to load invoices.json:', e.message);
    }
  }
}

function persist() {
  mkdirSync(config.dataDir, { recursive: true });
  const arr = [...invoices.values()];
  // Atomic write: temp file + rename, so a crash mid-write can never leave
  // a half-written invoices.json behind.
  const tmp = file() + '.tmp';
  writeFileSync(tmp, JSON.stringify(arr, null, 2));
  renameSync(tmp, file());
}

export function createInvoice(fields) {
  const id = 'inv_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 8);
  const inv = {
    id,
    status: 'draft', // draft | quoting | created | funded | processing | completed | failed
    events: [],
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    ...fields,
  };
  invoices.set(id, inv);
  persist();
  return inv;
}

export function getInvoice(id) {
  return invoices.get(id) || null;
}

export function listInvoices() {
  return [...invoices.values()].sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
}

export function updateInvoice(id, patch) {
  const inv = invoices.get(id);
  if (!inv) return null;
  Object.assign(inv, patch, { updatedAt: new Date().toISOString() });
  persist();
  return inv;
}

export function pushEvent(id, event, detail = null) {
  const inv = invoices.get(id);
  if (!inv) return null;
  inv.events.push({ at: new Date().toISOString(), event, detail });
  inv.updatedAt = new Date().toISOString();
  persist();
  return inv;
}
