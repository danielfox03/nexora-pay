// Try more airdrop endpoints: dRPC airdrop service, 1RPC, Lava, publicnode, genesysgo,
// ankr (no key), blastapi public, thirdweb-free, chainstack-free.
const WALLET = '2rxgZQQ8FJhyjkfZiVBFDSd7d3ACCazrjqv2iM5FijsS';
const AMOUNT = 1; // SOL

async function post(url, body, headers = {}) {
  try {
    const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) });
    const t = (await r.text()).slice(0, 300);
    console.log(url, '->', r.status, t.replace(/\n/g, ' '));
    return { r, t };
  } catch (e) { console.log(url, 'ERR', e.message); return { r: null, t: '' }; }
}

// dRPC airdrop service (free, no key)
await post('https://airdrop.drpc.org/requestAirdrop', { address: WALLET, amount: AMOUNT, network: 'devnet' });
await post('https://airdrop.drpc.org/requestAirdrop', { publicKey: WALLET, amount: AMOUNT });

// 1RPC
await post('https://1rpc.io/solana-devnet', { jsonrpc: '2.0', id: 1, method: 'requestAirdrop', params: [WALLET, AMOUNT] });

// Lava
await post('https://solana-devnet.lava.build', { jsonrpc: '2.0', id: 1, method: 'requestAirdrop', params: [WALLET, AMOUNT] });

// publicnode airdrop
await post('https://solana-devnet.publicnode.com', { jsonrpc: '2.0', id: 1, method: 'requestAirdrop', params: [WALLET, AMOUNT] });

// genesysgo
await post('https://devnet.genesysgo.net', { jsonrpc: '2.0', id: 1, method: 'requestAirdrop', params: [WALLET, AMOUNT] });

// blastapi public solana
await post('https://solana-devnet.blastapi.io', { jsonrpc: '2.0', id: 1, method: 'requestAirdrop', params: [WALLET, AMOUNT] });

process.exit(0);
