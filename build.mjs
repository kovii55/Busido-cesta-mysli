// node build.mjs  →  dist/index.html (jeden samostatný soubor)
import { build } from 'esbuild';
import { readFileSync, writeFileSync, mkdirSync } from 'fs';
const r = await build({ entryPoints: ['src/main.js'], bundle: true, format: 'esm', write: false, external: ['https://*'], charset: 'utf8' });
mkdirSync('dist', { recursive: true });
writeFileSync('dist/index.html', readFileSync('src/index.html', 'utf8').replace('/*APP*/', () => r.outputFiles[0].text.replace(/<\/script/g, '<\\/script')));
console.log('OK dist/index.html');
