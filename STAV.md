# BUŠIDÓ: Cesta mysli – stav vývoje
Při pokračování: přiložit celý ZIP (nebo repozitář) a napsat, co upravit. Měnit jen dotčený modul.

## Moduly (src/)
- terrain.js – generování mapy · nav.js – NavGrid + A* · plan.js – DSL a jeho kontrola
- sim.js – stepQueue, zbraně, nepřátelé · parser.js – offline čeština · ai.js – Gemini/Gemma/OpenAI
- scenery.js – vzhled krajiny
- memory.js – hlášení, fakta, paměťové otázky
- planner.js – rozkazy z mapy · tutor.js – tutoriál · lang.js – jazyky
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

## Verze 2.0
- Týmy 3 / 5 / 10 (`makeWorld(seed,{size})`, sestava ROSTER v plan.js, `ALLIES` se mění přes `setTeam`). Od 5 se zbraně smějí opakovat.
- formations.js: tvary a místa; formwin.js: okno formace (tažení, vlastní tvar). Oddíly A/B/C: `sim.squads`, `enter()` v sim.js
  přepíná stav formace, plán má `squads` a `per`. U mostu a brodu se velká formace stáhne do zástupu.
- Nové zbraně nagae, wakizasi, kusarigama, suriken; doktríny vlny, kleste, vypad (`DOCTRINES`, `setDoctrine`); střelba za chůze (`snipe`).
- Psát, Klikat a Bez boje sdílejí jeden koncept (`drafts.plan`). Pokyny navazují na `standing()`; ⏭ přeskočí, ✂ zahodí dosavadní.
- memory.js: `pool` (ověřené položky), `scout` bez AI, `scenarioPrompt`/`applyScenario` s AI (záměr, léčka, hlášení), `terrainFacts`.
- ai.js: jeden opravný dotaz, 25 s odpočinek po 429, zrušení. Logika se hodnotí na konci (AI, jinak podle výsledku).
- figure.js: postava slitá do jedné sítě (10 na 10 má stejně vykreslení jako dřív 3 na 3). Štítky a pohyb se dopočítávají mezi kroky.
- menu.js + profile.js: domů, režimy, pokrok (dva grafy, hodnosti, odznaky), editor Velitele, záloha bez klíče.
- Testy navíc: `test/big.test.mjs`, `test/linked.test.mjs`. Adresa `#mapa=123&tym=10` otevře konkrétní bitvu.

## Verze 2.1
- Seznam kroků: formace, změna tvaru, rozpuštění, oddělení i následování jsou další krok (`form_up`, `break_up`, `signal` se společným `key`, `follow_group`).
  Má-li někdo rozdělanou práci, koncept drží celý seznam (`d.raw` v planner.js → `plan.raw` → `applyRaw` v sim.js). Bez rozdělané práce platí formace hned jako dřív.
- 👣 Jít za…: kdo, za kým (oddíl nebo bojovník), vzdálenost 2–12 m, potvrzení; kruh se odmítne. Ovál kolem každé formace pořád (`ovals`, `drawOvals`).
- Okno formace: jen označení, těla shora v měřítku. Pozdní rozkazy 3/4/5. 🏳 vzdání paměťových úloh (Paměť se nezapočítá).
- figure.js: nové přilby, čelenka, hřebeny v držáku, znak jako obtisk (`stamp`), civilní postavy.
- Příběh: story.js (StoryState `busido.pribeh`, výzvy pro AI, následky, stopy → skutečné informace), campaign.js (6 uzlů a 3 konce bez AI),
  stage.js + stageset.js (režírovaná scénka), storyui.js (karta). Bitva příběhu = `newBattle(size, seed, stav)`.
- Testy: `test/queue.test.mjs [počet]`, `test/story.test.mjs`, prohlížeč `test/v22.py look|order|story|ai`.

## Verze 2.2
- Formace drží pospolu: vedoucí zpomaluje podle nejopožděnějšího (`pace`), členové vybíhají k nepříteli jen kousek od svého místa, místo ve vodě nebo za řekou se stáhne k vedoucímu, u řeky zástup. Rozestup od 0,7 m (`GAP_MIN`). Měří `test/cohesion.test.mjs`.
- Taktika: spolubojovníci do 2,4 m ve formaci si kryjí bok (−18 až −30 %; zrušeno ve 4.8), rána do zad +35 %, úder z úkrytu +60 %.
- Hlášení nepřítele v porostu: `plan.suspects`, `suspect()` (2× v 3v3, jinak 3×), krok `fire_at`. Slovem i ťuknutím. `test/suspect.test.mjs`.
- Nepřátelé: `commandEnemies` (společný cíl, poplach), střelci couvají, čekají na sebe, obkličují, prohledávají porosty.
- Hlášení zvědů: `clueTo` střídá orientační bod, dva směry a půli cesty. Pohoří: `shape: 'range'` v terrain.js.
- Scénky: AI ve dvou krocích – scénář (`scenePrompt`) a režie (`directPrompt` v direct.js, přísná kontrola → opravný dotaz). Kulisy pieces.js (přes 40), hotová pozadí `BACK` ve stageset.js, přehrávač stage.js. Bez AI `autoDirect`. Další scénka se chystá po bitvě (`saga.prepare`).
- Prohlížeč: `test/v23.py scenes|ai|hills|mark`.
- Volnou chůzi po scénkách hráč NECHCE.

## Verze 2.3 – funkčnost bitvy
- Formace trvá, dokud ji hráč nerozpustí. Mění se jen přidáním, oddělením nebo přesunem člena; jejich ostatním zůstane. `planner.js`: `setFormation`, `breakUp`, `moveTo`, `quit`; `sim.js`: `release`.
- Každá formace má vlastní oddíl (`home`, `freeSquad`), oddílů je 24 (A–X), v kartě se ukážou jen použité. Označovat jde napříč oddíly. „Rozpustit“, rozestupy a „Zrušit následování“ platí jen pro označené (`marked`, `chasers`).
- Přesun mezi oddíly nemaže rozkazy. ↶ Zpět vrací poslední změnu celého konceptu (`snap`).
- Vlastní úkol člena formace (výstřel, kryt…) je krok v pořadí: `errand` dá vedoucímu `signal` (s `wait` na odeslané) a členovi `leave` + úkol + návrat. Vedoucí sám: `away` … `rejoin`. Testy `groups.test.mjs`, `queue.test.mjs`.
- AI: `understand.js` (text → plán). Formát `formations` je seznam, dál `release` a `disband`; prompt dostává `groups`. Sestava, pořadí a rozestupy se porovnají s tím, co je v textu doslova (`readForms` v parseru), a opraví se. Nevyžádaný útok se zahodí. Mezi modely přibyl `gemini-flash-latest`. Zkoušeno se skutečným Gemini.
- Zkouška v konzoli prohlížeče bez zásahu do hry: `await busido.zkus('Kiso a Mori do klínu', { before: ['…'] })`.
- Tvrze (`forts.js`, `fortview.js`): celá a zbořená, výstup po schodech nebo suti, hradba zachytí 45 / 28 % střel zdola, střelba shora +20 %, zblízka se přes hradbu nebojuje. Asi na polovině map, vlastní náhoda (seed + 505), nahradí nejvýš dva balvany. Test `forts.test.mjs`.

## Verze 2.4 – držení formace a útok čelem
- Srážka (`sim.clash`, `updateClash`): nepřítel do 6,5 m → formace drží tvar a natočí se k němu, první udeří čelo, teprve pak (`open`) se ostatní smějí vzdálit nejvýš 3 m od svého místa a pomáhají proti cíli čela. Po boji se vrátí a příště začíná zase čelo. Platí pro všechny tvary. Výjimky: čelo je zaskočené, padlo, je to střelec, nebo někoho z formace nepřítel zraní dřív.
- Stojící formace: čelo vyjde nepříteli pár kroků naproti a vrátí se (`sally`).
- Přesun: formace se do nového směru nejdřív natočí; komu je na místě překážka, plynule se zařadí do stopy vedoucího (`u.tuck` ve `slotPoint`) místo obíhání balvanu. Řada má vedoucího uprostřed.
- Překážky roztříděné po metrech (`world.cells`), výpočet je asi o čtvrtinu rychlejší. Test `clash.test.mjs`.

## Verze 2.5 – opravy podle skutečných bitev na notebooku
- Cíl keř nebo balvan: členové formace jdou za vedoucím a schovají se, až tam sám dojde (dřív běželi rovnou k cíli a předběhli ho). Formace se i před touhle cestou srovná.
- `follow_group`: kdo má jít za oddílem, necouvá; počká, až ho předejdou. Když oddíl stojí a po něm někdo střílí, schová se.
- `makeWay` / `aside`: kdo jen čeká na místě, kam se řadí jiná formace, uhne.
- `intercept`: na cestě nikdo nehoní nepřítele dál než 4,5 m a střelec si kvůli němu nehledá místo. `defend`: kdo stojí, kryje se nebo číhá, brání se i proti delší zbrani a vrátí se. Prozrazená léčka vyrazí na střelce.
- Zkoušet hlavně klepnutím na keř, balvan, tvrz a s někým mimo formaci; samotné body na volné zemi tyhle chyby neukázaly.

## Verze 2.6 – vyproštění, střelci na místě, balvany, čekání, přehlednější karta
- Oprava pádu z 2.5: `makeWay` spadlo, když se zablokovali dva nepřátelé (bitva zamrzla).
- `unstick` v sim.js + `wayOut` v nav.js: kdo stojí v uzavřené kapse, nebo jde a 4,5 s se nehne, přesune se na nejbližší volné místo.
- Střelec ve formaci při míření nezpomaluje, nevykračuje ani necouvá, drží své místo.
- Karta „Klikat na mapě“: hlavní tlačítka nahoře, zbytek v rozbalovacích přihrádkách (`panel` v planner.js, otevřená je vždy jedna).
- „Schovat za balvany u nás“: každý označený dostane jiný nejbližší balvan na jižní straně.
- Čekání (`WAITS`): enemy_near, any_fires, enemy_fires, ally_fires, enemy_fires_or_near. Parser: kdo čeká, stojí před „až“.
- `sim.lineup`: jména v horní liště zleva doprava podle nástupu.

## Verze 2.7 – proti hráči
- (nahrazeno ve verzi 4.0, viz `relay.js`) `net.js`: seznámení přes veřejný PeerJS (kód párty = id `busido-cesta-mysli-v1-KÓD`, náhodný soupeř = společné id podle velikosti), dál přímý kanál WebRTC. Odkaz `#party=KÓD`.
- `duel.js`: každý počítá jen svůj tým a posílá polohy, výstřely a rány (`sim.net.out`); cizí tým je loutka. Ránu vyhodnotí majitel zasaženého.
- `makeWorld(seed, { duel: 'a' | 'b' })`: mapa souměrná podle středu, bez tvrzí. Soupeř je otočený o 180°, proto se souřadnice posílají s opačným znaménkem.
- Rytmus: všechny pauzy pro celý tým, úsek 7 s, 3 min na první rozkaz, 90 s na pauzu, bez paměťových otázek. Zprávy od soupeře se vždy ověřují a nikdy nejdou do HTML.
- Balvanů je na každé straně aspoň tolik, kolik je bojovníků. Otevřená přihrádka v kartě nahradí ostatní tlačítka.
- Zkouška: `node test/duel.test.mjs`. Obě strany musí mít stejnou VERSION.

## Verze 2.8 – pevná těla, úkryty po dvou, body cti, karta s okny, celá obrazovka
- `separate` v sim.js: bojovníci sebou nikdy neprojdou (dřívější `ghost` je pryč). Jdoucí odtlačí stojícího, `slip` = protlačuje se bokem. Zkouška: `node test/bodies.test.mjs`.
- „Schovat za úkryty u nás“ (akce `rocks`): nejbližší balvany, zdi a stohy na jihu, nejvýš dva na úkryt. Jeden konkrétní balvan pro formaci nebo víc označených = všichni za něj, v řadách, tlačí se.
- Body cti v profile.js: `honorFor` (GAIN klesá, PAIN roste s hodností), každá bitva si ukládá `honor`, `gain`, `best`. Staré bitvy se převedly tak, aby hodnost zůstala. Odemčený vzhled podle `best`.
- Karta „Klikat na mapě“: Výbava nahoře, hlavní možnosti vidět pořád, okno Formace / Čekat / Oddíly pod nimi, Rozkazy stále otevřené dole.
- Oddálení kamery podle velikosti bitvy. `manifest.webmanifest` + ikony = přidání na plochu bez řádku prohlížeče; tlačítko ⛶.
- Na později: skutečná aplikace (balíček pro Android z téhle stránky, např. TWA nebo Capacitor). Odchod z rozehrané bitvy zatím čest neubírá, vyřeší to pravidlo „bitva se musí dohrát“.

## Verze 2.9 – označování, názvy zbraní v okně formace, střelci se zařadí za chůze
- `tap`: každé ťuknutí na bojovníka ho k označeným přidá nebo odznačí, i když je člen formace. Ovál označí celou formaci, jen když není označený nikdo.
- Karta: Zpět, Smazat změny, Přeskočit pokyn, Zahodit dosavadní jsou první hlavní možnosti, i v prvním rozkazu. Všechny hlavní možnosti jsou vidět vždy.
- Okno formace: `labels` v formwin.js hledá pro název zbraně místo bez překrytí, případně obrázek zmenší.
- `toRanks` v sim.js: je-li dalším krokem formace, střelec se odpoutá hned (zastaví ho jen nepřítel do 2,5 m), ostatní, když se na ně čeká. Střelec na pochodu nestojí a střílí za chůze.
- Zkoušky: `test/select.test.mjs`, `test/late.test.mjs`.

## Verze 3.0 – různorodé mapy, průzkum bez nápovědy, formace od dvou, volná místa
- `makeWorld`: každá strana má svůj počet úkrytů (3v3: 2–6, 5v5: 3–8, 10v10: 5–13) i porostů a svoje rozmístění (`plan`, `rocks`). Vždy aspoň jeden úkryt na dva bojovníky, tábory zůstávají volné. Jen mapa pro souboj hráčů je dál souměrná, aby byla férová.
- Průzkum: svědci i pořadí se střídají, nespolehlivý mluví jako ostatní a prozradí ho jen drobnost (`LIES`). U AI se označení typu „zrádce“ odstraní (`EXPOSED`) a hlášení se zamíchají.
- Všechny tvary jdou od dvou lidí. `fullSize` = kolik míst má celý tvar, `places` = pořadí obsazování, `f.slots` = kdo stojí jinde (`{slot}` volné místo tvaru, `{back, side}` vlastní místo, `$` původní tvar).
- Okno formace: volná místa jsou kolečka (kolečko → bojovník). Tažením se jen vymění, nebo vznikne vlastní místo, nikdy se nepřichytí na volné.
- Text ve hře nejde označit (mimo pole na psaní), aby dlouhé podržení nespouštělo vyhledávání Chromu.
- Karta: „Všichni“ a „Zrušit označení“ mají vlastní řádek pod jmény.
- Zkoušky: `test/scout.test.mjs`.

## Verze 3.1 – souboj s vlastními mapami, záložní AI, dostřel, minihry
- Souboj hráčů: `makeWorld(seed, { duel, even })`. `even: false` = různorodá mapa (jiný terén, počty úkrytů i tvrze); host ji vidí normálně, soupeř otočenou o 180° (`turnWorld`, `turnFort`). Volbu posílá zakladatel ve zprávě `start`.
- Rytmus souboje: první rozkaz celému týmu, pauzy jen za sebe, celému týmu nejvýš `SHOUTS`× jako proti počítači. Bez průzkumu a otázek. Každý hráč používá svoje klíče k AI, klíče se neposílají.
- AI: `PROVIDERS` v ai.js (Gemini, OpenRouter, Groq, ChatGPT, jiné). `runners` střídá firmy, `callTacticalAI` se po 0,3 trpělivosti nebo po chybě ptá další a bere první použitelnou odpověď. Přetížení a vyčerpání si pamatuje v `resting`. Dotazy jsou samostatné, přepnutím se kontext neztratí.
- Příběh: okolnost „pripraveni“ už nedává životy, nepřátelé začínají za kryty (`digIn`). U AI platí jen s `delay` hodiny nebo den, jinak se zruší.
- Vystřelit do porostu: `reach` v planner.js kreslí dostřel označených a barví porosty (zelená, žlutá, oranžová), `shotWarnings` upozorní na chůzi dopředu a na překážku.
- Minihry: `mini.js` (úlohy s jediným řešením, úrovně, mince mon, výhody), `quiz.js` (otázky), `miniui.js` (obrazovky). Výhody `PERKS` se používají před bitvou proti počítači. Mince kupují vzhled (`mon:40` v profile.js). Body cti dávají dál jen bitvy.
- Balvan už nestojí před schody tvrze.
- Zkoušky: `test/mini.test.mjs`, rozšířené `ai`, `duel`, `story`.

## Verze 3.2 – minihry bez výhod, přikrčení, nepřátelské formace, scénky a hlášení, mikrofon, účet, bezpečnost
- Minihry: výhody do bitvy (`PERKS`) jsou zrušené. Mince kupují jen vzhled, první kolo dne na ★★★ přidá 10 mon.
- Přikrčení (`posture`, `low`, `overhead` v sim.js; `STANCE`, `bend` ve figure.js): za krytem se postava nezmenší, ale jde do podřepu, plíží se pomaleji a část střel ji přeletí. Při míření a úderu vstane.
- Nepřátelé: `formCorps`, `stepCorps`, `sim.corps` – chodí a bojují ve formacích, mají 100 životů jako naši.
- Cíl dosažený v boji se počítá jako splněný (`passed`), kromě úkrytu, čekání a držení místa (`staysAt`).
- Scénky: `where` a `state` u postav (na_hradbe, u_brany, stranou; svazany, raneny, kleci, sedi), hlídá je `standing` v direct.js a `PLACES`/`STATES` ve stageset.js.
- Hlášení před příběhovou bitvou: `recon` u bitvy (zvědové, narychlo, cestou) a `reconFor` v memory.js.
- Poslední bitvy: `recentBattles` – vynechaný den seznam vyprázdní.
- Mikrofon: `voice.js`. Rozpoznávání řeči v prohlížeči, slovo se ukáže po 750 ms beze změny, jména a zbraně se srovnají podle bitvy, na konci text doladí AI.
- Účet: `cloud.js` (přihlášení, ukládání s číslem verze, střet dvou postupů), `accountui.js` (Nastavení), `saves.js` (hlášení o uložení), `firebase.js` (údaje projektu, zatím `null` = účty vypnuté), `firestore.rules`, návod `UCTY.md`. Přihlášený nemá zálohu ani „Smazat celý postup“. Klíč k AI se do účtu nikdy neposílá.
- Souboj: `createGuard` v duel.js hlídá tvar, velikost a počet zpráv, `sim.net.cheat` nemožné tahy. Podvod souboj ukončí a nepočítá se.
- build.mjs přidává bezpečnostní pravidla stránky (CSP) a otisky cizích knihoven. Při změně verze Three.js nebo Firebase je nutné otisky přepočítat.
- Zkoušky: nové `stage`, `voice`, `cloud`; rozšířené `ai`, `duel`, `story`, `mini`, `clash`.

## Verze 3.3 – přátelé, party s chatem, žebříček, obyčejné bitvy bez příběhu
- Menu: samostatné tlačítko příběhu je pryč. HRÁT spouští přesně to, co je na kartě režimu (3, 5, 10, Proti hráči, Příběh; `lastPick` v profile.js).
- Obyčejné bitvy nemají s příběhem nic společného: nepřátelé mají náhodný klan (`setClan`, jen příběh je přejmenuje na Kurogane), AI dostane zákaz vůdců a pomsty, `TALE` v memory.js zbytky vyřadí a nápady z hlášení se pamatují zvlášť pro bitvy a pro příběh.
- Hlášení jsou vždy přímá řeč: Kramář: „Bla bla.“ (`speak` v memory.js; `{a}` v textu = ženská koncovka).
- „Tady je nepřítel“: za bitvu nejvýš 1 keř (3 na 3), 2 (5 na 5), 3 (10 na 10) – `suspectLimit`.
- Party (`party.js`): spojení dvou hráčů trvá mezi bitvami. Kdo dřív ťukne na Vybrat bitvu, vybírá (počet, mapa, čas na rozkaz), druhý přijme nebo odmítne; při souběhu má přednost zakladatel, výběr bez pohybu po minutě propadne. Bitva dostane `channel()`, jeho zavření party neukončí. Po výpadku se host vrátí na stejný kód. `net.js`: `openRoom` drží kód otevřený.
- Přátelé (`social.js`): kód hráče, žádosti, vizitky (jméno, čest, stav), pozvánky. Ve Firestore jsou to kolekce `kody`, `vizitky`, `pratele`, `pozvanky`. Obrazovky a chat jsou v `peopleui.js`. Chat se nikam neukládá a s náhodným soupeřem není.
- Účet používá celý Firestore (kvůli živým změnám), ne verzi lite.
- Zkoušky: `party`, `social` (skutečný text `firestore.rules` přeložený do JS v `fakefire.mjs`), rozšířený `scout`.

## Verze 3.4 – Útok a Drž podle hráče, kdo vede formaci, čekání v sekundách, plynulý souboj
- Nalezená příčina „všichni se teleportovali“: na některých souměrných mapách (2–4 %) ucpaly překážky přechod přes řeku, vyprošťování pak považovalo celý tým za uvězněný a ve druhé vteřině ho přeneslo na druhý břeh. Generátor teď průchodnost ověří a ucpaný přechod uvolní (`connected` v nav.js), oba břehy platí za volnou krajinu (`openGround`) a vyproštění nikdy neposune dál než o 4 m.
- Souboj hráčů neskáče ani po výpadku spojení: zprávy soupeře se přehrávají podle času bitvy (`receive`, `flow` v duel.js), obě hry se samy srovnávají do stejného tempa (`tempo`), postava soupeře se nikdy nepohne rychleji než 9 m/s (`follow`, `drift` v sim.js). Když od soupeře nic nechodí, bitva stojí a `#stall` napíše proč. Vypršení času na rozkaz se také ohlásí.
- Útok: střelec mimo formaci stojí na dostřel od nejbližšího nepřítele a před bližším couvá (`standOff`, `firingSpot`, `backOff`). Formace samých střelců dělá totéž jako celek, smíšenou vede čelo až na tělo (`closeIn`), střelci střílejí ze svých míst. Samotný Útok pro řadového člena formace nic neznamená a hra to napíše (`muteText` v planner.js).
- Drž = `hold_position` s `guard: true` (`holdPlace`, `holdFormation`): každý brání místo, kde rozkaz dostal nebo kam ho dovedl předchozí krok, nikoho nehoní a hledí na nejbližšího nepřítele. Celá formace má bráněné místo ve svém oválu a natáčí se čelem. `hold_position` bez `guard` je jen vnitřní „stůj“.
- Útok i Drž končí smazáním, nebo hned následujícím Čekat… (`cutShort`). Kdo nebyl s formací, vrátí se do ní.
- Kdo vede: vedoucí je ten, kdo je v okně formace nejvíc vpředu, pak nejblíž středu, pak náhoda (`foremost`). Když čelo odejde na vlastní úkol, vede zatím zástupce a formace pokračuje (`stepOut`, `stepIn`, `f.chief`), po padlém `mend`. Tvar se nikdy nepřeskupí, zůstane mezera (`freeze`, `without`).
- Čísla členů (`numbers`, `f.rank`) jsou nezávislá na tom, kdo vede. Po trvalém odchodu nebo smrti se posunou, po dočasném ne.
- Čekat [x] s (i desetinné) na mapě i slovem: „počkejte 2,5 s“, „po třech vteřinách“, „útočte 5 sekund“ (`secondsIn` v parser.js).
- Kusarigama patří mezi střelce (`ranged`, `thrown`), závaží letí na řetězu.
- Zkoušky: nová `attack` (odstup, padlí, zástupce, čísla, bránění, čekání slovem).

## Verze 3.5 – hodnocené a přátelské souboje, výpadek do 10 sekund, Logiku hodnotí jen AI
- Souboj je buď hodnocený (body cti a Logika), nebo přátelský (nic se neukládá). Volí se u party i u rychlého hledání (`rated`), druhý hráč vidí před přijetím tabulku všech podmínek (`details` v peopleui.js).
- Výpadek (`dropout`, `resumed`, `watch` v main.js, `DROP`, `QUIET`, `stand`, `rules`, `snapshot`, `adopt` v duel.js): do 10 sekund se hraje dál. U toho, kdo zůstal, vede soupeřovy bojovníky jeho hra (`sim.net.stand`), po návratu si hráč převezme stav bitvy od toho, kdo hrál. Počítá se každý výpadek zvlášť.
- Nad 10 sekund: přátelský souboj jen skončí, v hodnoceném prohrává ten, komu spojení vypadlo (`probe`, `online`). Před prvním bojem se nepočítá nic (`atStake`).
- Odchod nebo zavření hry během hodnoceného souboje je prohra. Rozehraný souboj je v localStorage `busido.souboje`, vyrovná se při dalším spuštění (`payOff`, `settleOld`). Při `pagehide` se souboj odpojí dřív než party (`closing`), jinak by hra vzala vlastní odchod jako odchod soupeře.
- Obnovení spojení: party zůstává i s kódem, `openRoom({ again })` a `renew` v net.js, `attach`, `swap`, `mend` v party.js. Cizí hráč během bitvy dostane `full`.
- Logiku hodnotí jen AI ve všech režimech (`judge`), hra sama nikdy. Hodnocení doběhne a uloží se, i když hráč mezitím odejde do menu nebo do party (`keep` v ai.js). Bez AI je „bez známky“, do ničeho se nepočítá a dá se zkusit znovu (`#judge`). Paměť smí hodnotit i hra, protože zná správné odpovědi.
- Známá mez: když jsou oba na internetu, ale přímé spojení mezi nimi už nejde obnovit, považuje každý za odpojeného toho druhého.
- Zkoušky: rozšířené `duel` a `party`.

## Verze 3.6 – „Čekat…“, seřazení formace, přímé střely, štít Tate
- „Čekat…“ patří k příkazu před ním: ukončí jen ten (Útok, Drž, Jít za…, úkryt) a řada pokračuje (`cutBy`, `cutShort` v sim.js). Po přesunu se čeká na místě.
- Nalezená chyba: celá formace dostala „Schovat za úkryty“ a pak „Čekat…“; čelo zůstalo ve svém úkrytu napořád a další rozkazy se neprovedly. Teď je to společný úkol (`together`), „Čekat…“ se připojí ke každému zvlášť (`waitApart` v planner.js, `crew`) a potom se sejdou.
- Čas běží, i když se bojovník zrovna brání nebo je zaskočený. „Drž, čekat, až přijdou blízko“ se počítá, až když formace na místě opravdu stojí (`settled`).
- Odpočet je vidět nad bojovníkem i při útoku a bránění (`countdown`), v pauze je vypsané, co už mají splněné a jak dlouho to trvalo (`doneText`, `u.did`).
- Formace se seřadí před každou cestou, i bez boje (`formingUp`, `s.lined`). Čelo čeká, dokud jsou opoždění pozadu, a jen když se někdo zasekne, pomalu popojde (`lag`). Kdo má v cestě balvan, zařadí se kousek za čelo, ne až na konec (`lane` v `slotPoint`).
- Luk, šuriken a kusarigama trefí každého, kdo jde přímo na střelce (`headOn`, `straight`); platí pro oba týmy. Mušketa beze změny.
- Tate: zepředu ubere třetinu rány nablízko (dřív polovinu) a 70 % střely (dřív 90 %), zranění 15 (dřív 12).
- Zkoušky: nová `rada`.

## Verze 3.7 – Turnaj proti botům, Turnaj hráčů, party až pro 8 hráčů
- `cup.js`: čistá logika stromu (`newCup`, `record`, `playBots`, `matchOf`, `standings`, `safeCup`). Sudý počet = vyřazovací dvojice, lichý = každý s každým a vypadne ten s nejméně výhrami (při shodě rozhodnou zbylé životy, pak los). Ze stejných výsledků vyjde všem stejný strom.
- `cupui.js`: nastavení turnaje proti botům, kreslení stromu (`drawTree`), odhalování výsledků zleva doprava, pohár. Rozehraný turnaj proti botům je v localStorage `busido.turnaj`.
- Zápas turnaje v main.js je `bout`. Body cti se nemění (`cup: true` u uložené bitvy, `honorFor` vrací 0) a z turnajů nejsou odznaky; Logika a Paměť se do Pokroku počítají. Proti botům je krátký průzkum (`arranged` v memory.js: dvě hlášení, nikdo neskrytý), souměrná mapa je `mirror` v makeWorld.
- `party.js` přepsaná: 2 až 8 hráčů, každý spojený s každým. Kód party drží nejstarší přítomný člen (`keeper`), po jeho odchodu ho převezme další. Každý má osobní vrátka (`nest`) s klíčem party, přes ně se spojení navazuje a po výpadku obnovuje. Kde přímé spojení nejde, předá zprávy jiný člen (`via`). Po úplném výpadku se hráč tři minuty zkouší vrátit na stejný kód (`seek`).
- Souboj ve víc lidech: kdo vybírá, vybere i soupeře (`vs`), ostatní zatím můžou hrát spolu.
- `cupnet.js`: turnaj hráčů. Strom má u sebe každý, výsledky potvrzuje nejstarší přítomný člen (`chief`, `decide`). Zápas začne, až mají oba otevřený strom (`cupg`). Kdo chybí déle než 8 sekund po vyřazení z party nebo turnaj opustí, prohrává. Na strom se po bitvě vrátí každý sám nejpozději za 45 sekund.
- V party jde z režimů vybrat jen Proti hráči a Turnaj hráčů.
- Zkoušky: nová `cup`, přepsaná `party` (šest hráčů, prostředník, odchod zakladatele, výpadky, turnaje 2 až 8 hráčů).

## Verze 3.8 – Tutoriál, výběr jazyka, štít Tate 40 %, dva chaty
- Štít Tate zepředu ubere 40 % rány nablízko (dřív 33 %) a 70 % ze střely.
- Režim Tutoriál (`tutor.js`): 15 pokynů s bublinou a zvýrazněným tlačítkem, pevná mapa (`SEED`), tři slabší nepřátelé, zranění našich je sníženo (`sim.easy`). Nic se neukládá do Pokroku. Nový hráč ho má předvolený (`lastPick` v profile.js), pak platí poslední vybraný režim. Kdo už hrál, tomu se výběr nezměnil.
- Výběr jazyka v Nastavení (`lang.js`): hra uvnitř běží česky a překládá se až text na stránce (MutationObserver), takže spolu můžou hrát hráči s různými jazyky. Hotové: čeština, angličtina, slovenština, němčina (`jazyky/*.json`). Dalších 25 jazyků přeloží AI hráče po částech; překlad je v localStorage `busido.preklad.<kód>`, přerušený naváže, nehotové texty jsou anglicky.
- AI dostává jazyk hráče (`note()`), diktování se přepne taky. Bez AI hra rozumí psaným rozkazům jen česky (slovensky zhruba); klikání a hotové příklady fungují ve všech jazycích.
- `CLAUDE.md` = pravidla pro každý chat, `VZKAZY.md` = vzkazy mezi chaty, `nastroje/sestav.sh` a `nastroje/testy.sh`.
- Zkoušky: nové `lang` (úplnost slovníků, texty z bitev, rozkazy a odpovědi v cizím jazyce) a `tutor`.

## Verze 3.9 – čelo první, střelec drží rozkaz, štít Tate 40 % i ze střel
- Formace (`regroup` v sim.js): když se nepřítel přiblíží na 11 m, čelo na chvíli zastaví, formace se srovná a natočí k němu, teprve potom jde do boje. Po každém skončeném souboji se začíná znovu od čela (`updateClash`). Čelo jde proti tomu, kdo ohrožuje jeho lidi jako první. Vede-li smíšenou formaci střelec, jde na tělo stejně jako šermíř a ostatní čekají, až se střetne on.
- Osamocený střelec na cestě (`walkTo`): nezastaví se kvůli boji, dojde na místo nebo za balvan a cestou obchází nepřátele nablízko (`findPath` s kruhy `fear`). Těsně u nepřítele nemíří, jen jde.
- Osamocený střelec při útoku (`escape`): couvá tam, kde má kolem sebe volno a odkud na nejbližšího dostřelí. Neutíká do rohu mapy.
- Formace, kde je každý ve svém úkrytu: „Čekat 5 s“ skončí všem najednou, až to dočká i poslední.
- Štít Tate ubere zepředu 40 % i ze střel (dřív 70 %).
- Zkouška `strelci`: cesta, kryt, držení místa, roh mapy, společné čekání a kdo se střetne první v opravdových bitvách.

## Verze 4.0 – čelo podle okna, chytřejší střelci, vyvážené zbraně, připojení přes prostředníky, lepší Logika
- **Kdo je „v čele“** (`foremost`, `crown` ve formations.js): 1. nejblíž přednímu okraji v okně formace, 2. nejvíc ve středu zleva doprava, 3. jsou-li mezi nimi střelci i někdo nablízko, střelci vypadnou, 4. ze zbylých rozhodne náhoda (pro stejnou bitvu a sestavu vždy stejná). Koho hráč určil sám („⤒ Do čela“, „Takeda v čele“), ten má mezi rovnocennými přednost (`f.head`). U Jeřábích křídel tedy vede špička křídla; první v pořadí stojí v ní. V okně formace je čelo označené zlatým kroužkem. Zkouška `celo`.
- **Osamocený střelec při Útoku** (`perch`, `skirmish`, `escape` v sim.js; `flood`, `roomy` v nav.js): ohodnotí celé okolí i s terénem. Hledá místo, odkud na nejbližšího dostřelí (balvan ani kopec nepřekáží), kam to mají nepřátelé nablízko daleko (chůze kolem balvanů, hradeb a přes brod), kde na něj nevidí jejich střelci a kde je kolem volno. Před tím, kdo jde na tělo, začne ustupovat dřív (0,85 dostřelu, nejvýš 15 m). S mušketou, kterou má nabitou, radši vystřelí, když je nepřítel u něj. Když se mušketa nabíjí a střílí se po něm, stojí radši krytý. Kusarigama zůstává u původního chování (`standOff`).
- **Zbraně**: čísla podle 4 000 bitev (každá zbraň u nás i u nepřítele, 3 na 3 i 5 na 5, jednotlivci i klín). Rozdíl v podílu výher mezi nejsilnější a nejslabší klesl z 33 na 10 bodů.
- **Připojování** (`relay.js`): hráči už se nespojují přímo, takže nikdo nezjistí IP adresu druhého a funguje to z každé sítě. Zprávy jdou přes veřejné servery MQTT (EMQX, HiveMQ, Eclipse, Mosquitto; port 443 u Eclipse projde i přísnými sítěmi) zašifrované klíčem, který si hry domluví (kód party → PBKDF2 → AES-GCM, potom ECDH). Poslouchá se na všech, mluví se přes jeden; když spadne, pokračuje se jiným bez ztráty zpráv. Servery vidí jen zašifrovaná data. Jsou zdarma a bez záruky; kdyby hra vyrostla, patří sem vlastní server (stačí změnit `BROKERS`, CSP si je z něj vezme samo). `Relay` má stejné rozhraní jako dřívější Peer, zbytek hry se neměnil. Zkouška `relay`.
- **Vzdané paměťové otázky**: v každé další pauze si velí jen Velitel.
- **Známka z Logiky** (`logika.js`): AI teď u každého rozkazu dostane, kdo měl jakou zbraň, kde stál, co hráč věděl o nepříteli, kdo byl v čele, jak hra rozkaz pochopila a co se do další pauzy stalo; k tomu sílu a slabinu zbraní na bojišti, jak kdo bojoval a pauzy, ve kterých hráč mohl velet a nevelel. Málo rozkazů nebo moc jednoduchý rozkaz známku srazí jen tehdy, když situace chtěla víc. Stejná pravidla (`LOGIC_RULES`) platí pro jednotlivé rozkazy i pro závěr. Zkouška `logika`.
- Široká formace u kraje mapy zastaví o kousek vedle, aby se tam vešla i křídla (`inside`). Kdo narazí na stojící skupinu, obejde ji celou (`move`).
- Bez AI: „jeřábí křídla“ se už neplete s obchvatem.

## Až bude hra hotová (přání hráče)
Po prvním rozkazu nepůjde bitvu vzdát, jen pozastavit nebo odejít. Bitva se průběžně uloží a po zapnutí se musí dohrát;
jiná do té doby nejde spustit. (Do té doby zůstává ⌂ a ↻ volné.)

## Další krok (popis od hráče, příloha „hlavní menu a příběh“)
1. Příběh (hráč ho odložil, teď je na řadě funkčnost bitvy)
2. Brnění v boji; další druhy úloh do miniher podle ohlasu hráče
3. Doladit obtížnost otázek a 10 na 10 podle zkušeností se skutečným Gemini

## Verze 4.1
**Rozehraná hra** (`resume.js`): Šarvátka, Střet, Velká bitva, příběhová bitva i kolo minihry přežijí odchod do menu, zavření hry i výpadek a hra do nich hráče sama vrátí. Ukládá se celý stav (do 50 kB, `localStorage` `busido.rozehrano` a `.stav`), v boji každé 2 s, jinak při změně fáze a při schování stránky; do zálohy ani do účtu nejde. Stav z jiné verze hry se nepoužije, tatáž bitva začne znovu. Neukládá se tutoriál, turnaje a souboje. Po načtení běží bitva naprosto stejně dál (hlídá to `test/resume.test.mjs`): kdo přidá do `sim` něco, co nejde uložit (funkce, typované pole), musí to vyjmenovat v `SKIP`.
Dokud je něco rozehrané, menu místo „změnit“ a HRÁT ukazuje „Pokračovat v bitvě / v minihře“, jiný režim ani minihra nejdou. Velitele jde upravit a v bitvě je to hned vidět. Tlačítko ↻ zmizí po prvním rozkazu, aby se bitva nedala zahodit. Úloha na zapamatování se po návratu vymění za novou.
**Party:** jen „Proti hráči“ a „Turnaj hráčů“, minihry ne. Kdo má nedohranou hru, nic s party nehraje (`w: 2` v pozdravu a tepu). Návrh bitvy dostanou všichni volní a hraje ten, kdo přijme první. Turnaj hrají a schvalují jen ti s dohranou hrou, musí jich být sudý počet a aspoň čtyři, jinak je tlačítko šedivé.
**Boj:** kdo jde za někým, schová se tam, kde se schová on (balvan i porost), jen přikrčením. „Vystřelit do porostu“ bez značky „Tady je nepřítel“ trefí skrytého v jednom případě ze tří; jak se nepřítel ukáže, mají to splněné i ti, kdo ještě nevystřelili. Střelci mimo formaci obcházejí dosah nepřátel a raději jdou mimo dohled jejich střelců, za jednoho nepřítele v cestě nejvýš o 5 m delší cestou (nejvýš trojnásobek).
**Ostatní:** z rozkazů zmizely řádky ✓ (co kdo splnil v minulém kole), jména nahoře mění jen kameru, „Čekat [x] s“ je v jednom rámečku, v turnaji proti botům nejsou paměťové otázky a Paměť se nehodnotí.
Testy: `resume`, `v41`, `party`.

## Verze 4.2
**Turnaj hráčů** jde i ve třech (výjimka), jinak dál jen sudý počet od čtyř. Tři hrají každý s každým, nejhorší vypadne a zbylí dva hrají finále. Lichý počet v kterémkoli kole včetně prvního = každý s každým (`cup.js`). Kdo z turnaje odejde během takového kola, je v něm poslední (`x` u kola), takže nebere místo tomu, kdo hraje dál.
**Servery:** místo Eclipse a Mosquitto jsou shiftr.io a TBMQ (`relay.js`). Chtějí veřejné jméno, které mají na webu; je v `LOGIN` a není to tajemství. Z notebooku autora odpověděly oba kolem 60 ms, bez ztráty i při 25 zprávách za vteřinu.
Testy: `cup`, `party`, `relay`.

## Verze 4.3
**Turnaj hráčů** jde i v pěti: každý s každým (10 zápasů), nejhorší vypadne, zbylí čtyři hrají semifinále a finále. Se sedmi ne. Při třech hráčích je u nastavení i u přijetí varování „neobvykle dlouhý“, při pěti „neobvykle hodně dlouhý“ (`longCup` v `peopleui.js`), jinde žádné.

## Verze 4.4
**Keře:** koho při zalézání do keře (nebo do vteřiny předtím) vidí kdokoli z druhého týmu, na jakoukoli dálku (od 4.5 nejvýš na 20 m), toho v něm vidí pořád, dokud nevyleze. Platí pro obě strany. Dřív to platilo jen do 14 m. Nezpozorovaně se teď z výchozích míst schová asi pětina léček místo devíti z deseti, je potřeba jít za kopcem nebo balvanem. Střelec ve skrytu sám nestřílí (`lies` v `sim.js`), jen na rozkaz k útoku nebo k výstřelu do porostu, a každý výstřel z keře ho prozradí, dokud z něj nevyleze. Nepřátelští střelci řízení hrou ze skrytu vystřelit můžou, tím se ale prozradí taky.
Test: `kere`.

## Verze 4.5
**Rozkazy** jsou v „Psát“ i v „Klikat na mapě“ stejné a dole (`ordersHtml` v `planner.js`): každý živý bojovník má řádek, vlevo písmeno oddílu. Rozkaz formace je napsaný jen u toho v čele („formace B jde na…“), ostatní „jde s formací“. Následování: „jde za oddílem B (4 m)“, i když po něm přijde „Čekat…“. S „Čekat…“ jde bojovník za oddílem dál, dokud se nedočká, i když ho už došel (dřív tím následování skončilo; `more` ve `follow_group`).
**Oddíly u jmen:** písmena jsou vidět vždycky od A po poslední obsazené (`seenSquads`). Prázdný oddíl zmizí, jen když je poslední v abecedě, A nikdy. „+ nový oddíl“ je za posledním viditelným. Jak si formace v boji berou oddíly, se nezměnilo.
**Keře:** zalézání je vidět nejvýš na 20 m (`SPOT`), nezpozorovaně se z výchozích míst schová asi 56 % léček.
**Turnaj hráčů** (`cup.js`, `cupnet.js` přepsané): z turnaje vypadne jen ten, kdo (1) je v boji 10 s bez spojení, (2) nenastoupí do 30 s, co se na něj čeká, (3) má na konci „každý s každým“ nejmíň výher, nebo sám odejde. Vypadlí z důvodů 1 a 2 a ti, kdo odešli, jsou horší než nejhorší: když v kole někdo takový je, další už nevypadne. Důvod je v `cup.away`. Krátký výpadek na stromu nikoho nevyřadí.
Nalezené chyby: výpadek 8 s na stromu odepsal hráči všechny zbylé zápasy; když se jeden vrátil na strom o chvilku dřív, druhému se ukázala výhra a o vítězi rozhodl los (`bye` teď nese výsledek); dva různé stromy po výpadku se už nesrovnaly (`merge`: platí ten, který je dál); pozdější odchod měnil pořadí minulých kol; party se po výpadku mohla rozdělit na dvě a nespojit (`visit`, `reach` v `party.js`); vracející se do plné party byl odmítnut.
Po zápase se na strom vrací sám, 12 s poté, co je na řadě další zápas (nejpozději za 45 s), a strom se otevře i z menu. V návrhu už není výběr „Proti hráči / Turnaj hráčů“, platí režim vybraný v menu (`penFits` v `menu.js`).
Testy: `rozkazy`, `cup`, `party`, `kere`.

## Verze 4.6
**Rozkaz je jeden záznam** (`d.log` v `planner.js`): každé ťuknutí, tlačítko i napsaný text (`record` → `enact`). Kroky mají číslo rozkazu `n`, které jim zůstane i v boji, takže se pozná, kdo všechno ho dostal (`orders`). Mazání záznam vyjme a zbylé se zadají znovu (`rebuild`; písmena oddílů drží `pin`). Z textu je každý pokyn zvlášť, stejný pokyn pro víc lidí je společný (`number`).
**Zpět:** bez označení (nebo se všemi) odebere poslední ze všech rozkazů, jinak poslední z rozkazů označených; vždycky všem, kdo ho dostali. „Čekat…“ je s příkazem před ním jedno (`rootOf`, `bundle`). Úpravy rozestupů se vrací zvlášť. Když v téhle pauze už nic není, bere rozkazy z dřívějška. Hned po „Zahodit“ nebo „Smazat změny“ vrátí, co se smazalo (`d.trash`). V pauze, kde hráč velí jen sobě, zruší jen to svoje a rozkaz celé formace nechá.
**Zahodit dosavadní:** smaže všechny rozkazy označených (bez označení úplně všem) včetně „utvoří klín“ a „jde za…“, společné i ostatním. Hotová formace trvá dál, tu ruší „Rozpustit“.
**Zrušené dřívější rozkazy** jdou do plánu jako `cut` a z front je vyjme `cutList` v `sim.js` (kdo je na vlastní pěst, vrátí se k formaci; co běží a nezrušilo se, pokračuje).
**Oddíly se mění postupně:** kdo má ještě co dělat, přejde do oddílu až potom (krok `break_up` se `squad`). Kdo jde za oddílem, který teprve vznikne, jde za tím, kdo do něj přejde první. V „Rozkazech“ je vlevo „A → B → C“, vpravo „utvoří klín ▲ (3, 1.7 m), změna na oddíl B → formace jde na…“, ostatní mají na konci vždycky „jde s formací“ (`tale`). Rozkaz patří formaci, ne oddílu.
Oprava: po návratu do rozehrané pauzy nefungovaly zkratky k oddílu v konceptu (`revive`).
Testy: `zpet`, `rozkazy`.

## Verze 4.7
**Tutoriál má deset kol** ve čtyřech sekcích (`lessons.js`): Úplné základy (První rozkaz, Pauzy a paměť, Rozkaz vlastními slovy), Rozkazy naplno (Řada pokynů a „Čekat“, Formace, Oddíly a „Jít za…“), Boj a terén (Zbraně a střelci, Balvany, keře a léčky, Obchvat do zad), Velení (Zkouška velitele). HRÁT otevře výběr kol, hrát jde kterékoli, ⌂ kdykoli vrátí na výběr. Splněné kolo (výhra nebo výklad do konce) má ✅, uloží se do `busido.tutorial` a do zálohy jako `tutorial`.
Kolo = pevné bojiště (`seed`, `foes`, `ours`, `easy`) + `steps` (text `t`, co svítí `at`, kdy platí `when`, kdy je hotovo `done`). `rhythm: 'team'` = hráč velí všem v každé pauze. Rádce v `tutor.js` přeskočí, co už hráč udělal sám. Když měníš pravidla boje nebo mapy, pusť `tutor`: každé kolo zkouší devětkrát podle rad rádce.
**Nastavení bitev po sekcích** (`section` v `cupui.js`): kolik proti kolika, mapa, čas na rozkaz, hodnocení… v Turnaji, Proti hráči, Turnaji hráčů i u náhodného soupeře. Volby jsou stejné.
**Turnaj hráčů:** v kole „každý s každým“ stačí, aby jeden vypadl (10 s bez spojení, nenastoupil do 30 s, odešel), a kolo hned skončí (`close` v `cup.js`, `rounds[r].x`); rozehrané zápasy se zruší a ostatní jsou za chvilku v dalším kole. Na stromu je každý aspoň 10 s (`REST` v `cupnet.js`, zpráva `z: 1` = jsem tu, ale ještě oddychuju), stejně i v turnaji s boty. Dokud se hraje nebo teprve bude hrát kolo „každý s každým“, je na stromu jeho popis (`aboutRound`).

## Verze 4.8
**Body na mapě jsou kruhy** (`circle`, `landed`, `ring` v `sim.js`). Ťuknutí určí střed. Kdo dojde do kruhu, je na místě a už se nepřetlačuje; kdo má dostat místo vedle ostatních, má ho v kruhu kolem bodu. Po „Bez boje na místo“ bez formace se všichni rozestaví kolem cíle (`endMarch`). „Drž“: jednotlivec se smí pohybovat uvnitř kruhu, víc lidí se stejným rozkazem má společný střed (`heldPlace`), formace se drží tak, aby bod zůstal v jejím oválu, nejvýš 3 m od jejího středu (`holdFormation`, `AREA`). Totéž za úkrytem: kdo se na své místo nedostane, zůstane, kde je krytý, nebo si najde jiné (`shutOut`), dřív balvan obíhal dokola. Ve formaci, jejíž čelo stojí, na místo nedosažitelné přes překážku po čase přestane běhat (`beside`).
**Limit pronásledování i pro boj nablízko** (`intercept`, `DETOUR` = 5 m): kdo má nejdřív někam dojít, smí si kvůli nepříteli prodloužit cestu jen o tolik. Kdo mu stojí v cestě nebo na dosah, s tím bojuje vždycky.
**Nekonečné pokyny** (`endless`): „Útok“ na nejbližšího, „Drž“ a „Jít za…“ samy neskončí. Ukončí je přeskočení, smazání, nebo splněné „Čekat…“ hned za nimi. Další pokyn se vždycky zařadí za ně a hra to připíše do hlášky (`stuckNote`). Útok na určitého nepřítele končí jeho pádem. (Formace za „Drž“ a „Útokem“: viz 4.9.)
**„Čekat…“** se připojí za poslední rozkaz, klikáním i textem. Kdo žádný nemá, u toho se nepřidá a hra to řekne (`nothingToWait`, `waitsForNothing`). Každý řádek v „Rozkazech“ končí „→ nemá rozkaz/drží“ (`END`).
**Zpět po „Zahodit“ nebo „Smazat změny“** vrátí smazané jen tehdy, když jsou označení všichni, nebo nikdo.
**„Do boje“ / „Pokračovat“** je až úplně dole pod „Rozkazy“ a jde vidět a ťuknout, teprve když je karta sjetá na konec (`deep` v `main.js`, třída `go-on`). Každá pauza a každá záložka začíná nahoře.
**Zrušené krytí sousedů** ve formaci (ubíralo 18 až 30 % rány): pravidlo i všechny texty. Formace má výhodu v tom, že dojde pohromadě a ostatní hned pomůžou čelu.
**Tutoriál, nová verze:** rady „v boji“ (`stay: true`) zůstanou vidět i po něm, dokud hráč neklikne na „Dál“. Jen první kolo má `rhythm: 'team'`. „Rozkaz vlastními slovy“, „Řada pokynů“, „Formace“ a „Oddíly“ mají `rhythm: 'solo'` (v pauze jen za sebe, týmu přes 📣, bez otázek), ostatních pět je jako opravdová bitva: otázka, pak jen za sebe, 📣 omezeně. Každé z nich má připravenou otázku (`QUESTIONS`).
Parser: „a počkejte“ je samostatný pokyn („schovejte se a počkejte na výstřel“ dřív čekalo jako první).
Testy: nové `kruhy` (točení okolo bodu a úkrytu, vylákání z trasy) a `nekonecne` (řady za nekonečnými pokyny, „Čekat…“); `tutor` hlídá i počet normálních bitev a rady z boje.

## Verze 4.9
Srovnání verze 4.8 s tím, co autor chtěl dřív. Souhrn všech přání je nově v `PRANI.md`.
**Přísné pořadí i pro formace:** utvořit, změnit tvar a rozpustit čeká za „Útokem“, „Drž“ i „Jít za…“, dokud je hráč nepřeskočí, nesmaže, nebo se nesplní „Čekat…“ hned za nimi. Dřív je formace sama ukončila (`toRanks`, zrušeno). Hra to připíše k hlášce u každého přidaného pokynu (`record` → `stuckNote`). Rozestupy platí hned (`setFormation` s `free`).
**Odchod z formace** na „Útok“ ani „Drž“ nečeká; odejde-li čelo, převezme rozkaz formace další (`breakUp`).
**„Přeskočit pokyn“** u celé formace přeskočí jen to, co dělá ona teď; společný krok, na který ostatní čekají, nesmaže.
**„Čekat…“** bez označení se připojí za úplně poslední rozkaz. Když rozkaz mají jen někteří z označených, přidá se jim a u ostatních je ❌ hláška. Psané „počkejte na výstřel a pak zaútočte“ naváže na dosavadní rozkaz; kdo žádný nemá, do té doby brání místo (`holdFirst`).
**Psaná formace** v další pauze nahradí dosavadní „Útok“ nebo „Drž“ (`newly` v `merge`): „Všichni do klínu“ = utvoří klín hned a pokračují v tom.
**Hlášky** ❌ a „sám neskončí“ i hlášky v „Psát“ si kartu samy posunou, aby byly vidět (`tell`).
Testy: rozšířený `nekonecne`.

## Verze 5.0
**Kryt za balvanem** (`gunsFor`, `shade`, `coverSpot`, `updateCover`, `shutOut`, `keepCover` v `sim.js`): schovaný je vždy na straně odvrácené od nejbližšího známého střelce; co jde, kryje i před dalšími. Každých 0,4 s zkontroluje, jestli na něj střelec nevidí, a když ano, přesune se: v podřepu a třetinovou rychlostí chůze (`CREEP`, `u.snug`). Dřív čekal, až se směr změní o víc než 23°, u dvou střelců se schoval někam mezi a se střelcem blíž než 4,5 m od balvanu se přestal hýbat úplně. Kdo se na místo nedostane, zkusí jiné (`u.shut`).
**Psané rozkazy jdou na konec řady** (`typed` v `planner.js`, volá ho `main.js` i `busido.zkus`): nejdřív `clear` (zahodit), potom `skip` (přeskočit), zbytek se přidá. Platí bez AI i s AI: AI vrací jen nové kroky, ne celý seznam (`RULES` v `ai.js`).
**Pořadí jako ve větě:** kroky řečené před formací mají `early` (parser `mark`, u AI značka `{"type":"form_up"}` v krocích) a `merge` je zadá dřív než formaci. „Zaútočte v klínu“ = nejdřív klín.
**Parser:** zahoď / smaž / zruš rozkazy (i jen někomu), místo toho, přestaň(te), nečekejte; „utvoří formaci“ bez tvaru; „v klínu, Takeda první“ je pořadí pro všechny; útok ve formaci míří na nejbližšího, na střelce jen když to hráč řekne.
**„Přeskočit pokyn“** vynechá i „Čekat…“ za ním.
**Tutoriál:** „Balvany, keře a léčky“ vede hráče až do konce bitvy (`late` = krok, který přijde na řadu později), „Rozkaz vlastními slovy“ vysvětluje řadu a zahození.
Se skutečnou AI nové zadání vyzkoušené není (klíč tu není), jen s připravenými odpověďmi.
Testy: nové `kryt` a `psane`.

## Známé meze
Připojení přes prostředníky je vyzkoušené i naživo z jednoho notebooku (dva hráči, celá bitva bez výpadku): přes EMQX a HiveMQ. Dvě zařízení v různých sítích ještě ne.
Jeřábí křídla o deseti lidech jsou 15 m napříč a otáčejí se kolem špičky, kde stojí čelo: obrat mezi balvany může trvat i přes půl minuty.
Klín a jiné velké formace o deseti lidech se mezi překážkami kolem bráněného bodu srovnávají až třičtvrtě minuty, potom stojí.
Keř + obchvat: offline parser rozumí běžným obratům, ne libovolné větě.
V cizím jazyce rozumí volně psaným rozkazům jen AI. Slovosled vložených slov může občas znít nepřirozeně (překládá se po částech věty).
## Fáze 2
Širší statistiky, balíček pro Google Play.
