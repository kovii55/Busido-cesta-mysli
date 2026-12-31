// node build.mjs  →  dist/index.html (jeden samostatný soubor)
import { build } from 'esbuild';
import { createHash } from 'crypto';
import { readFileSync, writeFileSync, mkdirSync } from 'fs';
const r = await build({ entryPoints: ['src/main.js'], bundle: true, format: 'esm', write: false, external: ['https://*'], charset: 'utf8' });
const app = r.outputFiles[0].text.replace(/<\/script/g, '<\\/script');

// Cizí knihovny smí mít jen přesně tenhle obsah. Kdyby je někdo na serveru vyměnil, prohlížeč je nespustí.
const FB = 'https://www.gstatic.com/firebasejs/13.5.1/firebase-';
const map = JSON.stringify({ imports: {}, integrity: {
  'https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js': 'sha384-61S/Nu32S3E5+n+KpCOTb2eRYps6fVKm+9Gz1QBvSePFthb46f063Aa/qe/lykFZ',
  [FB + 'app.js']: 'sha384-MfjlSCRB5DyFkO5wROQ+8uZeqep+JTPVb5hYKXHxzkdia7TJzfPCdV9sxoTY6TFP', [FB + 'auth.js']: 'sha384-bJqloEhIHdrx23IaJGxKfpNfnyNCD3rVVoknu//x4yktkvTIiIJwjm6mRCTU5rNj', [FB + 'firestore.js']: 'sha384-4ell4VyO4K84XgSsZRvybJ+IZjx9ZR3rVQyTezC6edNw/3eFUiiKCAIao58y9fCb',
} });
// Prohlížeč spustí jen skripty téhle hry (podle otisku) a jinam než na zabezpečené adresy se nespojí (adresu „Jiného API“ si hráč píše sám, proto https obecně).
const sha = t => `'sha256-${createHash('sha256').update(t).digest('base64')}'`;
const html = readFileSync('src/index.html', 'utf8').replace('/*APP*/', () => app), code = /<script type="module">([\s\S]*?)<\/script>/.exec(html)[1];
const relays = [...readFileSync('src/relay.js', 'utf8').matchAll(/'(wss:\/\/[^/']+)/g)].map(m => m[1]).join(' '); // prostředníci pro společnou hru
const csp = [
  "default-src 'none'", `script-src ${sha(map)} ${sha(code)} https://cdn.jsdelivr.net/npm/three@0.160.0/ https://www.gstatic.com/firebasejs/ https://apis.google.com`,
  "style-src 'unsafe-inline'", "img-src 'self' data: blob:", "media-src 'self' data: blob:", "font-src 'self' data:", "manifest-src 'self'", "worker-src 'self' blob:",
  `connect-src 'self' https: ${relays} http://localhost:* http://127.0.0.1:*`,
  'frame-src https://*.firebaseapp.com https://accounts.google.com', "base-uri 'none'", "form-action 'none'", "object-src 'none'",
].join('; ');
const head = `<meta http-equiv="Content-Security-Policy" content="${csp}">\n<meta name="referrer" content="strict-origin-when-cross-origin">\n<script type="importmap">${map}</script>\n`;
mkdirSync('dist', { recursive: true });
writeFileSync('dist/index.html', html.replace(/(<meta charset=[^>]*>\s*)/i, m => m + head));
console.log('OK dist/index.html');
