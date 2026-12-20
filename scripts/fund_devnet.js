// Fund the local wallet 2rxgZQQ on devnet: SOL airdrop + USDC devnet attempt.
const WALLETS = {
  sol: '2rxgZQQ8FJhyjkfZiVBFDSd7d3ACCazrjqv2iM5FijsS',
};
const USDC_DEVNET = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
const RPCS = [
  'https://api.devnet.solana.com',
  'https://devnet.helius-rpc.com/?api-key=', // no key, will 401 but informative
  'https://rpc.ankr.com/solana_devnet',
  'https://solana-devnet.g.alchemy.com/public',
];

async function rpc(url, method, params) {
  const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) });
  let j; try { j = await r.json(); } catch { j = { raw: (await r.text()).slice(0, 120) }; }
  return { status: r.status, j };
}

// 1) SOL airdrop 1 SOL
console.log('=== SOL airdrop 1 SOL ->', WALLETS.sol, '===');
for (const url of RPCS) {
  try {
    const { status, j } = await rpc(url, 'requestAirdrop', [WALLETS.sol, 1000000000]);
    const sig = j.result;
    const err = j.error;
    console.log(url, 'HTTP', status, sig ? 'AIRDROP ' + sig : ('ERR ' + (err && err.code) + ' ' + (err && err.message)));
    if (sig) {
      // confirm
      await new Promise((res) => setTimeout(res, 2000));
      const b = await rpc(url, 'getBalance', [WALLETS.sol, { commitment: 'confirmed' }]);
      console.log('   balance now:', b.j.result && (b.j.result.value / 1e9), 'SOL');
      break;
    }
  } catch (e) { console.log(url, 'FETCH ERR', e.message); }
}

// 2) USDC devnet: try requestAirdrop on the SPL mint (some devnet mints support it)
console.log('\n=== USDC devnet attempt ->', WALLETS.sol, '===');
for (const url of ['https://api.devnet.solana.com', 'https://solana-devnet.g.alchemy.com/public']) {
  try {
    const { status, j } = await rpc(url, 'requestAirdrop', [WALLETS.sol, USDC_DEVNET, 10000000]); // 10 USDC (6 dec)
    console.log(url, 'HTTP', status, j.result ? 'USDC ' + j.result : ('ERR ' + (j.error && j.error.code) + ' ' + (j.error && j.error.message)));
  } catch (e) { console.log(url, 'FETCH ERR', e.message); }
}
console.log('done');
