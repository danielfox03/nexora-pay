// Generate a devnet Solana wallet for Nexora Pay.
// Saves secret key (base58) + public key to .env.local (gitignored).
import { Keypair } from "@solana/web3.js";
import fs from "node:fs";
import path from "node:path";

const kp = await Keypair.generate();
const pub = kp.publicKey.toBase58();
const secretB58 = bs58encode(Buffer.from(kp.secretKey));

function bs58encode(buf) {
  // base58 encode
  const ALPHABET = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
  let digits = [0];
  for (const byte of buf) {
    let carry = byte;
    for (let i = 0; i < digits.length; i++) {
      const x = digits[i] * 256 + carry;
      digits[i] = x % 58;
      carry = Math.floor(x / 58);
    }
    while (carry) {
      digits.push(carry % 58);
      carry = Math.floor(carry / 58);
    }
  }
  let s = "";
  for (const byte of buf) {
    if (byte === 0) s = "1" + s;
    else break;
  }
  for (let i = digits.length - 1; i >= 0; i--) s = ALPHABET[digits[i]] + s;
  return s;
}

const dir = path.resolve(".");
const envFile = path.join(dir, ".env.local");
let env = "";
if (fs.existsSync(envFile)) env = fs.readFileSync(envFile, "utf8");

const lines = [
  `NEXORA_WALLET_PUB=${pub}`,
  `NEXORA_WALLET_SECRET_B58=${secretB58}`,
];
// append only new keys if not present
const existing = new Set(env.split("\n").map(l => l.split("=")[0]));
let toAdd = lines.filter(l => !existing.has(l.split("=")[0]));
if (env && !env.endsWith("\n")) env += "\n";
env += toAdd.join("\n") + "\n";
fs.writeFileSync(envFile, env);

console.log("PUBLIC_KEY=" + pub);
console.log("SECRET_B58=" + secretB58);
console.log("saved to .env.local");
