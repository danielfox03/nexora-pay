// Audit .env.local: key names + value lengths (no secret values printed).
import fs from 'node:fs';
const raw = fs.readFileSync('.env.local', 'utf8');
for (const line of raw.split(/\r?\n/)) {
  const t = line.trim();
  if (!t || t.startsWith('#')) continue;
  const eq = t.indexOf('=');
  if (eq < 0) continue;
  const k = t.slice(0, eq).trim();
  let v = t.slice(eq + 1).trim();
  const quoted = (v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"));
  if (quoted) v = v.slice(1, -1);
  const tail = v.length > 12 ? v.slice(0, 4) + '…' + v.slice(-4) : v;
  console.log(k.padEnd(34), 'len=' + String(v.length).padStart(4), quoted ? 'quoted' : '', tail);
}
