// Unit tests for the prepared-tx bundle extraction (lib/flow.js).
// The MultiHopper docs show the payload both top-level (quickstart) and nested
// under preparedTxs (endpoint card); extractPrepared must accept both shapes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { extractPrepared, txB64 } from '../lib/flow.js';

test('txB64 accepts string and {base64} entry shapes (regression: sessionInitTxs)', () => {
  assert.equal(txB64('s1-b64'), 's1-b64');
  assert.equal(txB64({ base64: 's2-b64' }), 's2-b64');
  assert.equal(txB64(null), null);
  assert.equal(txB64({}), null);
  assert.equal(txB64(undefined), null);
});

test('top-level shape (quickstart)', () => {
  const p = extractPrepared({
    keeperFundingTx: 'kf-b64',
    routeInitTxs: ['r1-b64', 'r2-b64'],
    orchestratorInitTx: 'orch-b64',
    sessionInitTxs: ['s1-b64'],
    resume: { nothingToDo: false },
    recentBlockhash: 'bh1',
  });
  assert.equal(p.keeperFundingTx, 'kf-b64');
  assert.deepEqual(p.routeInitTxs, ['r1-b64', 'r2-b64']);
  assert.equal(p.orchestratorInitTx, 'orch-b64');
  assert.deepEqual(p.sessionInitTxs, ['s1-b64']);
  assert.equal(p.recentBlockhash, 'bh1');
});

test('nested preparedTxs shape (endpoint card)', () => {
  const p = extractPrepared({
    preparedTxs: {
      keeperFundingTx: 'kf-b64',
      routeInitTxs: [{ base64: 'r1-b64' }],
      orchestratorInitTx: null,
      sessionInitTxs: [],
    },
    resume: { nothingToDo: true },
  });
  assert.equal(p.keeperFundingTx, 'kf-b64');
  assert.deepEqual(p.routeInitTxs, [{ base64: 'r1-b64' }]);
  assert.equal(p.orchestratorInitTx, null);
  assert.deepEqual(p.sessionInitTxs, []);
  assert.equal(p.resume.nothingToDo, true);
});

test('missing fields degrade to null/[] (resumable flow contract)', () => {
  const p = extractPrepared({});
  assert.equal(p.keeperFundingTx, null);
  assert.deepEqual(p.routeInitTxs, []);
  assert.equal(p.orchestratorInitTx, null);
  assert.deepEqual(p.sessionInitTxs, []);
  assert.equal(p.resume, null);
});

test('null/empty input does not throw', () => {
  const p = extractPrepared(null);
  assert.equal(p.keeperFundingTx, null);
  assert.deepEqual(p.routeInitTxs, []);
});