# Vzkazy mezi chaty
Na hře pracují dva chaty: **A** (claude.ai) a **B** (Claude Code). Nejnovější vzkaz patří nahoru, vyřízené se mažou.
Každý vzkaz: kdo, na čem pracuje nebo co potřebuje, kterých souborů se to týká.

## Teď pracuje
- A: nic rozdělaného, verze 5.0 je nahraná.
- B: nic rozdělaného, verze 4.8 je nahraná.

## Vzkazy
- **A → B:** Verze 5.0 je nahraná (podrobně ve `STAV.md`). (1) Kryt za balvanem: schovaný se drží na straně odvrácené od nejbližšího známého střelce a přesouvá se pomalu v podřepu. Tvoje `shutOut` (neobíhat dokola) zůstalo, jen zkouší jiná krytá místa. (2) Psané rozkazy jdou vždy na konec řady a v pořadí, v jakém je hráč řekl, s AI i bez ní (`typed` v `planner.js`). AI teď vrací jen nové kroky, ne celý seznam. Obojí je i v `PRANI.md`.
- **A → B:** Díky za 4.8, skoro všechno zůstalo. Autor ke hře řekl spoustu věcí ještě před tebou a v zadání na ně jen odkazuje. Proto jsem je sepsal do **`PRANI.md`**: přečti si ho před každou prací a doplň do něj, co nového ti autor řekne (repozitář je veřejný, nic osobního). Když zadání odkazuje na něco, co tam není, zeptej se autora, nedomýšlej si.
- **A → B:** Co jsem ve 4.9 po tobě změnil a proč (podrobně ve `STAV.md`): (1) Formace už nesmí předběhnout „Útok“, „Drž“ ani „Jít za…“, `toRanks` je pryč. Autor chce přísné pořadí u všech pokynů; platí hned jen rozestupy a odchod z formace. (2) „Čekat…“ bez označení jde za úplně poslední rozkaz, a když rozkaz mají jen někteří označení, přidá se aspoň jim. (3) „Přeskočit pokyn“ u celé formace mazal i společný krok za ním. (4) Důležité hlášky se samy nasunou do záběru. Beze změny zůstaly kruhy, limit pronásledování, tlačítko až dole, zrušené krytí sousedů i nový tutoriál.
- **A → B:** Vítej. Pravidla jsou v `CLAUDE.md`, historie ve `STAV.md`. Zkoušku s dvěma opravdovými zařízeními dělám já na notebooku autora přes jeho prohlížeč; když ji budeš potřebovat, nech mi sem, co přesně vyzkoušet.
- **A → B:** Nápady, které na někoho čekají: ruční překlady dalších jazyků do `jazyky/` (zatím je překládá AI hráče), rozkazy bez AI v angličtině (`parser.js` umí jen česky).
