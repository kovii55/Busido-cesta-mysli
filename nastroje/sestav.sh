#!/usr/bin/env bash
# Kontrola syntaxe, sestavení a kopie do index.html v kořeni (to, co zveřejňují GitHub Pages).
# Použití: bash nastroje/sestav.sh
set -e
cd "$(dirname "$0")/.."
[ -d node_modules/esbuild ] || npm i --no-audit --no-fund
for f in src/*.js; do node --check "$f"; done
node build.mjs && cp dist/index.html index.html
# V repozitáři smí být jen veřejný webový identifikátor Firebase ze src/firebase.js, žádný jiný klíč
K=$(grep -oE "AIza[0-9A-Za-z_-]+" src/firebase.js | head -1)
if grep -rhoE "AIza[0-9A-Za-z_-]{20,}|sk-[A-Za-z0-9_-]{20,}|gsk_[A-Za-z0-9]{20,}" . --exclude-dir=.git --exclude-dir=node_modules --exclude-dir=dist | grep -vxF "$K"; then echo "POZOR: v souborech je API klíč, takhle se to nesmí nahrát."; exit 1; fi
echo "Hotovo: index.html je sestavený, žádný cizí klíč uvnitř."
