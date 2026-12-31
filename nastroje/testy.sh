#!/usr/bin/env bash
# Všechny testy enginu. Použití: bash nastroje/testy.sh [jméno testu…]; N=12 (počet map) zkrátí dlouhé testy.
cd "$(dirname "$0")/.."
[ $# -eq 0 ] && set -- $(ls test/*.test.mjs | sed 's|test/||; s|\.test\.mjs||')
for t in "$@"; do echo "== $t"; a=; [ "$t" = cohesion ] && a=5; N=${N:-12} timeout 900 node "test/$t.test.mjs" $a 2>&1 | tail -6 | cut -c1-600; done
