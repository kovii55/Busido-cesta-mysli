# BUŠIDÓ: Cesta mysli – pravidla pro každý chat, který na hře pracuje

Vzdělávací 3D taktická hra o samurajích (paměť a logika). Běží v prohlížeči, hlavně na mobilu, i na počítači.
Živě: https://kovii55.github.io/Busido-cesta-mysli/ (GitHub Pages z větve `main`, soubor `index.html` v kořeni).

## Než začneš
1. `git pull` na větvi `main`. Na hře pracují **dva chaty** (jeden na claude.ai, druhý v Claude Code), druhý mohl mezitím něco nahrát.
2. Přečti `VZKAZY.md` (co druhý chat dělá nebo potřebuje) a v `STAV.md` poslední verzi a „Známé meze“.
3. Přečti `PRANI.md`: všechno, co autor ke hře řekl a co teď platí. Autor své starší zadání neopakuje, druhý chat ho proto nemusí znát. Když autor řekne něco nového, doplň to tam.
4. Na čem budeš pracovat, zapiš do `VZKAZY.md` a hned nahraj, ať se chaty nepotkají na stejných souborech.

## Přání autora hry (platí stále)
- Odpovídej česky, tykej, stručně a jednoduše. Nejdřív výsledek, bez zbytečných podrobností o kódu.
- Nepřepisuj hru od začátku. Rozvíjej ji postupně a po modulech, měň jen to, co zadání chce. „Kromě těchto věcí vše nech jak je.“
- Vzhled: tmavý pergamen, červená pečetní tlačítka. Velikosti textů a tabulek neměň.
- Hru zkoušej v opravdových bitvách, ne jen testy enginu.
- Kvalitní změny nahraj rovnou na GitHub do `main`. Když smíš nahrávat jen do vlastní větve, založ pull request a autorovi napiš, ať ho sloučí.
- Po každé verzi: zvyš `VERSION` v `src/main.js` (hráči s různou verzí se nespojí) a dopiš oddíl do `STAV.md`.
- Texty ve hře jsou krátké a jasné česky, hráči se tyká.

## Bezpečnost (slova autora, platí vždy)
- „NIKDY nezapisuj můj API klíč do kódu, do commitu ani do žádných souborů v repozitáři. Klíč zůstává výhradně v `localStorage` přes okno nastavení. Pokud budeš chtít API klíč otestovat z terminálu, požádej mě o dočasné vložení do proměnné prostředí v terminálu (neukládej ho na disk ani do git historie).“
- Export zálohy: „nikdy neexportovat API klíč!“
- `apiKey` v `src/firebase.js` je veřejný webový identifikátor Firebase, ten tam být smí. Přístup hlídají pravidla v `firestore.rules`; do konzole Firebase je vkládá autor sám, takže na změnu pravidel ho upozorni.
- Texty od hráčů, z AI a od soupeře po síti ber jako cizí data: `esc()` před `innerHTML`, kontrola tvaru zpráv.
- Repozitář je veřejný: nepiš do něj nic osobního.

## Sestavení a testy
- `bash nastroje/sestav.sh` – kontrola syntaxe, sestavení, kopie do `index.html`, hlídání klíčů. Bez toho se změna na webu neukáže.
- `bash nastroje/testy.sh` – všechny testy (`Selhání: {}` = v pořádku; malá čísla, která tam byla už dřív, jsou popsaná ve `STAV.md`), nebo jen vybrané: `bash nastroje/testy.sh sim orders lang`.
- V konzoli prohlížeče: `busido.sim` (stav bitvy), `await busido.zkus('Kiso a Mori do klínu')` (zkouška porozumění bez zásahu do hry).

## Jak je hra postavená (`src/`)
- **Engine bez vzhledu:** `terrain` mapy, `nav` hledání cest, `plan` jazyk rozkazů a jeho kontrola, `sim` průběh boje, `formations`, `places` jména míst, `forts`.
- **Rozkazy:** `parser` čeština bez AI, `ai` spojení s AI a zadání, `understand` spojí obojí, `planner` klikání na mapě a záznam rozkazů pro „Zpět“, `formwin`, `voice` diktování.
- **Paměť:** `memory` hlášení, fakta, otázky, známky. **Logika:** `logika` podklady a pravidla známky. **Tutoriál:** `lessons` kola (bojiště, výklad krok za krokem), `tutor` rádce a výběr kol.
- **Příběh:** `campaign` texty, `story`, `storyui`, `direct` režie, `stage`, `stageset`.
- **Více hráčů:** `net` spojení podle kódu, `relay` šifrovaný přenos přes veřejné servery MQTT (nikdy ne přímo mezi hráči, jejich IP se nesmí prozradit), `duel` souboj = dvě zrcadlové bitvy, `party`, `peopleui`, `social`; turnaje `cup`, `cupui`, `cupnet`.
- **Rozehraná hra:** `resume` uloží a načte celou bitvu nebo kolo minihry; co je v `sim`, musí jít uložit (`test/resume.test.mjs`).
- **Postup a účet:** `profile`, `cloud`, `accountui`, `firebase`. **Minihry:** `mini`, `miniui`, `quiz`.
- **Obraz:** `render`, `scenery`, `figure`, `pieces`, `fortview`. **Hlavní obrazovky:** `main` bitva, `menu`, `index.html` vzhled.
- **Jazyky:** `lang`. Uvnitř běží hra česky, překládá se až text na stránce podle `jazyky/en.json`, `sk.json`, `de.json` ({česky: překlad}); ostatní jazyky přeloží AI hráče.

## Když přidáš nebo změníš text ve hře
Dopiš ho do všech tří souborů v `jazyky/` (místa `{0}`, `{1}` zůstávají, `{a}` je česká koncovka podle mluvčího) a spusť `node test/lang.test.mjs`, ten řekne, co chybí.
Texty, které hráč nevidí (zadání pro AI), patří do `nastroje/neprekladat.json`. Text od hráče obal prvkem s `data-raw`, jinak by se překládal.
