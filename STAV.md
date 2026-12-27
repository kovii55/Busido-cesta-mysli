# BUŠIDÓ: Cesta mysli – stav vývoje
Při pokračování: přiložit celý ZIP (nebo repozitář) a napsat, co upravit. Měnit jen dotčený modul.

## Moduly (src/)
- terrain.js – generování mapy · nav.js – NavGrid + A* · plan.js – DSL a jeho kontrola
- sim.js – stepQueue, zbraně, nepřátelé · parser.js – offline čeština · ai.js – Gemini/Gemma/OpenAI
- scenery.js – vzhled krajiny
- memory.js – hlášení, fakta, paměťové otázky
- planner.js – rozkazy z mapy
- render.js – 3D a kamery · main.js – fáze a UI · index.html – vzhled
Sestavení: `npm i && node build.mjs` → dist/index.html · Test: `node test/sim.test.mjs`

## Hotovo (verze 0.1)
Procedurální terén, A*, DSL + stepQueue, oba vzorové rozkazy (offline), 8 zbraní s unikátností, obě kamery,
pauzy po 5 s, inspekce plánu, nastavení AI + test spojení.

## Verze 0.2
Jména míst (levý/pravý most, brána…) v parseru i pro AI (places.js), 2–3 přechody a 1–3 brány, hornaté mapy,
pevné překážky a zábradlí, keř zpomaluje a skrývá, ruce + animace zbraní, letící šípy,
před rozkazem jsou vidět jen 0–2 nepřátelé bez zbraní (přání hráče).
Testy: `node test/sim.test.mjs` a `node test/features.test.mjs`
index.html v kořeni repozitáře = sestavená hra pro GitHub Pages (po sestavení zkopírovat z dist/).

## Verze 0.3
Rozkazy a formace platí i v dalších kolech; útok trvá, dokud stojí nepřítel; formace (zástup, řada, klín)
s pořadím podle rozkazu, každý má vlastní místo. Test: `node test/orders.test.mjs`

## Verze 0.4
Cestou bojují s nepřítelem, který jim vstoupí do cesty, pak pokračují v rozkazu; „v této formaci“ nechá seřazení;
střelec zahnaný do kouta střílí. Test: `node test/intercept.test.mjs`

## Verze 0.5
Pořadí ve formaci přesně podle rozkazu (i přes AI), klín = trojúhelník, rozestupy; náhodné zbraně pro oba týmy
(nepřátelé mají vždy aspoň jednoho střelce, vlastní výbavu jde měnit); rozkazy ťukáním do mapy (planner.js,
bez AI): cíle a trasy, kryt, keř, útok na viditelného nepřítele, formace, oddělení. Zaseknutí o stojícího
spolubojovníka opraveno. Testy: `node test/order.test.mjs`, `node test/planner.test.mjs`

## Verze 0.6
Přesun bez boje (mapa i psaní) s dočasnou formací a obnovou té předchozí; popis zbraní (🗡); kamera drží sledovaného
uprostřed volné plochy a překážky před ním zprůhlední; kryt na jihu / odvráceně od viděných střelců;
vedoucí jde při řazení ostatním naproti. Test: `node test/escape.test.mjs`

## Verze 0.7
Přání hráče: z formace vede jen „Oddělit“/„oddělte se“ nebo rozpuštění. Samostatný úkol člena (i bez boje) je odbočka,
po splnění se vrací; u krytu, keře a „drž“ čeká na místě do nového rozkazu velitele formace.

## Verze 0.8
Na mapě kolečko kolem formace (ťuknutí dovnitř = celá, na člověka = jen on). Rozkaz formaci (i kryt, keř a další
trasa) plní všichni spolu: kryjí se u stejného balvanu, vedoucí počká, znovu se seřadí a jdou. Test: `node test/together.test.mjs`

## Verze 0.9
Kolečko vybírá formaci jen bez označených; rozkaz celé formaci ≠ rozkaz samotnému vedoucímu (formace počká, on se
vrátí); tlačítko „Zrušit označení“; k formaci lze přidat bojovníka (tvar = stane se členem, bez tvaru jde za ní
s nastavitelným odstupem 2–10 m).

## Verze 1.0
- Psát / Klikat na mapě / Bez boje na místo: každý režim má vlastní koncept, potvrzením platí jen aktivní; výbava v 1. kole ve všech.
- Klín: první úder má čelo (`waitsForLead` v sim.js); ostatní dřív jen po zásahu, střelci smějí pálit při obraně.
- AI (ai.js): nová šablona se všemi taktikami (solo, tail, march, reakce, rozestupy), snapshot jen s tím, co hráč ví,
  `extractAndRepairJson`, opakování při 5xx/síti, záložní model i při nepoužitelném plánu, vlastní endpoint, skóre AI v 🧠
  (zatím se nezapočítává). Reakce `{when, do}` se vykonávají. Test bez sítě: `node test/ai.test.mjs`
- Terén: scenery.js (textury, voda, stíny, obzor), 5 krajin (THEMES), tvary kopců dome/mesa/ridge, druhy úkrytů
  bamboo/grass a krytů hay/ruin (jména v places.js). `#mapa=123` v adrese otevře konkrétní bojiště, `#hq` vypne úsporný režim.

## Verze 1.1 – paměť
- Rytmus (main.js): 1. rozkaz celý tým, pak střídavě otázka / „velí si jen Velitel“ (padne-li, další živý). 📣 celému týmu 3× za bitvu,
  v kterékoli pauze; kolo (`slot`) se tím jen posune a připravená otázka počká. Při otázce je obraz zamlžený.
- memory.js: `scout` (hlášení s nepřímými stopami, falešná stopa), `facts` (ověřená fakta s id), `brief` (typ otázky + preferovaná fakta),
  tři prompty: otázka → známka a dopad → závěrečné vyhodnocení (váhy). Každou odpověď AI hra ověří (`read*`, `allowed`).
  Bez AI nebo při chybě: `localQuestion`, `localGrade` (klíčová slova).
- sim.js: skrytý nepřítel (`lurk`, asi 70 % bitev), `spring` = zaskočení; dopady `applyEffect`: alert, ready, edge, misled, none.
  Nepřátelé se hráči ukazují jen číslem (`anon`). Výsledky paměti v localStorage `busido.pamet`, pohled shora = −50 %.
- Test: `node test/memory.test.mjs`

## Další krok (přání hráče)
1. 10 bojovníků na každé straně (dnes je trojice natvrdo v ALLIES, HUD, barvách, AI šabloně, memory.js nameRe), víc formací a zbraní, stejné zbraně vícekrát
2. Ověřit otázky a rozkazy se skutečným klíčem a doladit obtížnost; skóre Logiky a grafy; brnění; chytřejší doktríny; ikona a manifest

## Známé meze
Keř + obchvat: offline parser rozumí běžným obratům, ne libovolné větě.
## Fáze 2
Minihry, editor vzhledu, širší statistiky.
