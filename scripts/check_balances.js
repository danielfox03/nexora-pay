// Check devnet balances of candidate sourceOwner wallets.
const RPC = 'https://api.devnet.solana.com';
const cands = {
  '2rxgZQQ (seed[0:32] derived)': '2rxgZQQ8FJhyjkfZiVBFDSd7d3ACCazrjqv2iM5FijsS',
  '2ocit   (env NEXORA_WALLET_PUB)': '2ocitTeeM2XqQRnHHM6Y74B3bL5iU6vnnwUKgS9cRnYD',
  'CUTh    (owner, funded?)': 'CUTh6RLwTcnzRw9VCgkfNFf75JjHEtzx1cCCP2YhLu9b',
};
for (const [name, addr] of Object.entries(cands)) {
  try {
    const r = await fetch(RPC, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'getBalance', params: [addr, { commitment: 'confirmed' }] }) });
    const j = await r.json();
    const lam = j.result ? j.result.value : (j.error && j.error.message);
    const sol = typeof lam === 'number' ? (lam / 1e9).toFixed(9) : lam;
    console.log(name, '->', sol, 'SOL');
  } catch (e) { console.log(name, '-> ERR', e.message); }
}
