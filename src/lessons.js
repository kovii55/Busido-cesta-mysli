// Kola tutoriálu. Každé je krátká bitva s pevně připraveným bojištěm a výkladem, který jde krok za krokem.
// Krok: t = co rádce říká (text nebo funkce), at = co se má rozsvítit, done = kdy je hotový, when = ve které části bitvy platí, next = jde přejít i tlačítkem Dál,
// stay = rada z boje: zůstane vidět i po něm, dokud hráč neklikne na Dál; late = přijde na řadu až později v bitvě, rádce do té doby mlčí.
import { formationOf, squadOf } from './planner.js';
import { WEAPONS } from './sim.js';

const see = q => { const e = document.querySelector(q); return e && e.getClientRects().length ? e : null; }, act = (...l) => () => l.map(a => see(`[data-act="${a}"]`)).find(Boolean) ?? null;
const all = s => Object.entries(s.plan.units).flatMap(([id, l]) => l.map(q => ({ ...q, id }))), has = (s, ...t) => all(s).some(q => t.includes(q.type)), go = ['move_to', 'take_cover', 'hide_in_bush'];
const look = s => s.phase === 'observe', ord = s => s.phase === 'order', boj = s => s.phase === 'fight', pz = n => s => s.phase === 'pause' && s.n === n && s.kind !== 'question', live = s => s.sim.lineup.filter(id => s.sim.byId[id].hp > 0);
const forms = s => [0, 1, 2, 3].map(k => formationOf(s.sim, s.plan, k)).filter(Boolean), squad = (s, k) => live(s).filter(id => squadOf(s.sim, s.plan, id) === k), sure = () => see('#confirm') ?? see('#send');
// postupně rozsvítí: zrušit označení, jména, která se mají označit, a nakonec to, co se s nimi má udělat
const mark = (ids, next = () => null) => () => { const l = s1.plan.sel, id = ids.find(x => !l.includes(x)); return l.some(x => !ids.includes(x)) ? see('[data-act="deselect"]') : id ? see(`[data-pick="${id}"]`) : next(); };
// opakující se kroky
const START = { t: 'Až se rozhlédneš, ťukni na „Vydat první rozkaz“.', at: () => see('#go'), when: look, done: s => s.phase !== 'observe' };
const MAP = { t: 'Ťukni na „Klikat na mapě“.', at: () => see('[data-mode="map"]'), when: ord, done: s => s.mode !== 'text' };
const MAP1 = { ...MAP, t: 'Ťukni zase na „Klikat na mapě“.', when: s => pz(1)(s) && s.kind === 'team' };
const ALL = (t = 'Označ všechny: ťukni na „Všichni“.', when = ord) => ({ t, at: () => see('[data-all]'), when, done: s => s.plan.sel.length === live(s).length });
const ATTACK = (t = 'Přidej „⚔ Útok“.', when = ord) => ({ t, at: act('attack'), when, done: s => has(s, 'engage') });
const FIGHT = (t = 'Sjeď v kartě až dolů. V „Rozkazech“ si zkontroluj, co kdo udělá. Sedí to? Úplně dole je „Do boje“.') => ({ t, at: sure, when: ord, done: s => s.phase === 'fight' });
const ON = (n, t) => ({ t, at: sure, when: pz(n), done: s => s.phase !== 'pause' });
// normální pauza: hráč velí jen Veliteli a 📣 má omezeně
const sam = n => s => pz(n)(s) && s.kind === 'solo', tym = n => s => pz(n)(s) && s.kind === 'team';
const SHOUT = (n, t) => ({ t, at: () => see('#shout'), when: sam(n), done: s => s.kind === 'team' });
const ASK = (t = 'Paměťová otázka! Odpověz z hlavy. Když nevíš, dej „Nevím“, nic zlého se nestane.') => ({ t, at: () => see('#answer'), when: s => s.phase === 'pause' && s.kind === 'question', done: s => s.phase !== 'pause' || s.kind !== 'question' });

// zbyl už jen nepřátelský střelec
const lastGun = s => { const l = s.sim.units.filter(u => u.team === 'enemy' && u.hp > 0); return l.length > 0 && l.every(u => WEAPONS[u.weapon].ranged); }, end = kind => s => s.phase === 'pause' && s.kind === kind && lastGun(s);

export const SECTIONS = [['zaklad', '🌱 Úplné základy'], ['rozkazy', '📜 Rozkazy naplno'], ['boj', '⚔️ Boj a terén'], ['velitel', '🏯 Velení']];
// foes: [x, z, zbraň, životy, za kolik sekund vyrazí]; ours: zbraně našich; easy = jakou část zranění naši dostanou; rhythm 'team' = v každé pauze velí hráč celému týmu, 'solo' = v každé jen sobě a týmu přes 📣, bez rhythm = jako v opravdové bitvě (otázka, pak jen sobě)
export const LESSONS = [
  { id: 'prvni', sec: 'zaklad', name: 'První rozkaz', about: 'Rozhlédni se, označ své lidi a pošli je do boje.', size: 3, seed: 1701, rhythm: 'team', easy: 0.5, ours: ['katana', 'naginata', 'jari'], foes: [[-5, -13, 'katana', 130, 3], [1, -14, 'wakizasi', 130, 3], [7, -13, 'katana', 130, 8]],
    brief: 'Tři slabší nepřátelé. Nauč se dát první rozkaz.', intel: ['Hattori: „Jsou tři, stejně jako my.“'],
    end: ['Nejdřív označíš, komu rozkaz dáváš, potom řekneš, co má udělat.', 'Pokyny se plní popořadě a platí, dokud je nezměníš.', 'Boj se po pěti sekundách sám zastaví.', 'Tlačítko, kterým se pokračuje, je vždycky až úplně dole pod „Rozkazy“. Cestou si je zkontroluj.'],
    steps: [
      { t: 'Vítej! Jsi Velitel a vedeš tři samuraje. V boji nikoho neovládáš přímo, jen dáváš rozkazy. Já jsem rádce a všechno ti ukážu.', next: true, when: look },
      { t: 'Rozhlédni se. Táhni prstem nebo myší po bojišti, přibližuj tlačítky + a −. Nahoře ťukni na jméno a kamera půjde za tím bojovníkem. Rozkazy se tam nedávají, je to jen pohled.', at: () => see('#who'), next: true, when: look, done: s => s.looked },
      { ...START, t: 'Naši stojí u tebe, nepřátelé na opačné straně bojiště. Až se rozhlédneš, ťukni na „Vydat první rozkaz“.' },
      { ...MAP, t: 'Rozkaz můžeš napsat, namluvit, nebo naklikat. Začneme klikáním: ťukni na „Klikat na mapě“.' },
      ALL('Nejdřív označ, komu rozkaz dáváš: ťuknutím na mapě, nebo na jména tady dole. Teď ťukni na „Všichni“.'),
      { t: 'Ťukni na mapu kousek před své lidi, směrem k nepříteli. Místo, na které ťukneš, je střed kruhu, ve kterém se všichni zastaví.', when: ord, done: s => has(s, ...go) },
      ATTACK('Teď přidej „⚔ Útok“. Pokyny se plní popořadě: nejdřív dojdou na místo, potom zaútočí.'),
      FIGHT(),
      { t: 'Boj běží po pěti sekundách, pak se zastaví. Nad bojovníky vidíš životy a co zrovna dělají.', when: boj, stay: true, next: true },
      { t: 'Pauza! Teď můžeš rozkaz změnit. Rozkazy ale platí dál, dokud je nezměníš, takže když je všechno v pořádku, jen sjeď dolů a pokračuj.', at: sure, when: pz(1), done: s => s.phase !== 'pause' },
    ] },
  { id: 'pamet', sec: 'zaklad', name: 'Pauzy a paměť', about: 'Hlášení, paměťové otázky a pauzy, ve kterých velíš jen sobě.', size: 3, seed: 252, easy: 0.5, ours: ['katana', 'jumi', 'jari'], foes: [[-7, -14, 'jumi', 70, 25], [2, -15, 'tate', 100, 13], [8, -15, 'wakizasi', 100, 13]],
    brief: 'Hlášení tvých lidí si zapamatuj, hra se tě na ně zeptá.', intel: ['Takeda: „Napočítal jsem tři nepřátele.“', 'Hattori: „Jeden z nich má luk. Stojí vlevo.“'], ask: true,
    end: ['Před bitvou si zapamatuj hlášení, v boji už ho neuvidíš.', 'Za správnou odpověď možná dostanou tvoji bojovníci výhodu do boje. Za „Nevím“ se nic zlého nestane.', 'Pauzy se střídají: otázka, pak pauza jen za sebe. Celému týmu zavelíš tlačítkem 📣.'],
    steps: [
      { t: 'Tahle hra cvičí paměť. Před bitvou ti lidé hlásí, co viděli. V boji už to neuvidíš a hra se tě na to zeptá.', at: () => see('#cardBody ul'), next: true, when: look },
      { ...START, t: 'Přečti si hlášení. Zapamatuj si počty, zbraně a strany. Pak ťukni na „Vydat první rozkaz“.' },
      { t: 'Pošli všechny do boje, už víš jak: označ je, ukaž místo na mapě a přidej „⚔ Útok“.', at: () => see('[data-mode="map"]:not(.on)') ?? (has(s1, 'engage') ? sure() : !s1.plan.sel.length ? see('[data-all]') : has(s1, ...go) ? see('[data-act="attack"]') : null), when: ord, done: s => s.phase === 'fight' },
      { t: 'Za chvilku přijde první pauza. Jsou dva druhy: paměťová otázka a pauza, ve které velíš jen sobě. Střídají se.', when: boj, stay: true, next: true },
      { t: 'Paměťová otázka! Bojiště je v mlze, takže odpověz z hlavy, klidně jednou větou. Za správnou odpověď možná dostanou tvoji bojovníci výhodu do boje.', at: () => see('#answer'), when: s => s.phase === 'pause' && s.kind === 'question', done: s => s.phase !== 'pause' },
      { t: 'Výhoda může být různá: třeba tvoji bojovníci čekají na střelu a uhnou jí, nebo nepřítele zasáhnou silněji.', when: boj, stay: true, next: true },
      { t: 'V téhle pauze velíš jen sobě, tedy Veliteli. Ostatní plní dál, co už mají zadané.', next: true, when: pz(2) },
      { t: 'Chceš zavelet všem? Od toho je dole 📣. Jde to ale jen třikrát za bitvu, tak si to nech na důležitou chvíli.', at: () => see('#shout'), next: true, when: pz(2), done: s => s.kind === 'team' },
      ON(2, 'Nechceš nic měnit? Sjeď dolů a pokračuj.'),
    ] },
  { id: 'slovy', sec: 'zaklad', name: 'Rozkaz vlastními slovy', about: 'Napiš nebo namluv, co mají udělat, a zkontroluj to na mapě.', size: 3, seed: 1782, rhythm: 'solo', easy: 0.5, ours: ['katana', 'naginata', 'jari'], foes: [[-6, -13, 'katana', 110, 8], [0, -15, 'jari', 110, 8], [6, -14, 'wakizasi', 110, 14]],
    says: ['Všichni do klínu a pak zaútočte.', 'Drž pozici', 'Takeda do krytu', 'Ostatní zaútočte', 'Zahoď všechny rozkazy'], // věty z výkladu; když je hráč opíše v jiném jazyce, hra je pozná i bez AI
    brief: 'Tentokrát rozkazy napíšeš obyčejnou větou.', intel: ['Takeda: „Řekni, co máme dělat, a jdeme na to.“'],
    end: ['Rozkaz napíšeš obyčejnou větou, nebo ho namluvíš tlačítkem 🎤.', 'Ukázka na mapě prozradí, jak ti hra porozuměla.', 'Napsaný rozkaz se přidá na konec řady, stejně jako naklikaný. Má-li platit hned, začni: „Zahoď všechny rozkazy, a pak…“', 'Bez AI rozumí hra běžným obratům. S AI (v Nastavení, klíč je zdarma) i volné řeči.'],
    steps: [
      { ...START, t: 'Rozkazy nemusíš klikat. V tomhle kole je napíšeš obyčejnou větou. Začni tlačítkem dole.' },
      { t: 'Ťukni na „Psát“.', at: () => see('[data-mode="text"]'), when: ord, done: s => s.mode === 'text' },
      { t: 'Ťukni na některý hotový příklad, nebo napiš vlastní větu. Třeba: „Všichni do klínu a pak zaútočte.“', at: () => see('#order'), when: ord, done: s => s.text.trim().length > 7 || all(s).length > 0 },
      { t: 'Než rozkaz potvrdíš, podívej se, jestli ti hra dobře rozuměla. Ťukni na „Jen přidat do plánu a ukázat na mapě“.', at: () => see('#add'), when: ord, done: s => all(s).length > 0 || forms(s).length > 0 },
      FIGHT('Rozkaz vidíš na mapě i v „Rozkazech“. Klidně k němu něco doklikej, nebo připiš další větu. Pak dej „Do boje“.'),
      { t: 'V pauze to jde stejně. V normální bitvě v ní ale velíš jen Veliteli, tedy sobě.', when: boj, stay: true, next: true },
      { t: 'Zkus napsat, co uděláš ty. Třeba: „Drž pozici“. Pak to přidej do plánu. Zařadí se za to, co už máš. Nechceš nic měnit? Dej Dál.', at: () => see('[data-mode="text"]:not(.on)') ?? see('#order'), next: true, when: sam(1), done: s => all(s).length > 0 },
      { t: 'Týmu zavelíš přes 📣, třeba „Takeda do krytu“ nebo „Ostatní zaútočte“. Máš ho ale jen třikrát za bitvu.', at: () => see('#shout'), next: true, when: sam(1), done: s => s.kind === 'team' },
      ON(1, 'Tlačítkem 🎤 můžeš rozkaz i namluvit. Teď sjeď dolů a pokračuj v boji.'),
    ] },
  { id: 'rada', sec: 'rozkazy', name: 'Řada pokynů a „Čekat“', about: 'Víc pokynů za sebou, správná chvíle k útoku, Zpět a Zahodit.', size: 3, seed: 1656, rhythm: 'solo', easy: 0.5, ours: ['katana', 'naginata', 'jari'], foes: [[-6, -13, 'katana', 100, 9], [0, -14, 'jari', 100, 9], [7, -13, 'katana', 100, 12]],
    brief: 'Naplánuj víc kroků dopředu a počkej si na nepřítele.', intel: ['Hattori: „Ještě nevyrazili. Máme čas se připravit.“'],
    end: ['Každý pokyn se přidá na konec řady.', '„Útok“, „Drž“ a „Jít za…“ samy nikdy neskončí. Na další pokyn dojde, až je přeskočíš, nebo když hned za ně dáš „Čekat“.', '„Čekat“ se připojí za poslední rozkaz. Kdo žádný nemá, tomu přidat nejde.', '„↶ Zpět“ odebere poslední rozkaz označených, „✂ Zahodit dosavadní“ smaže označeným všechny.', 'Odstranění rozkazu, který byl zadán více bojovníkům, ho vždy smaže u všech.'],
    steps: [
      START, MAP, ALL(),
      { t: 'Rozkaz může mít víc kroků. Ťukni na mapu na jedno místo a potom ještě na druhé. Vznikne cesta přes obě.', when: ord, done: s => live(s).some(id => (s.plan.units[id] ?? []).filter(q => go.includes(q.type)).length > 1) },
      { t: 'Teď si počkejte. Otevři „Čekat“ a vyber „dokud nebude nepřítel skoro na dosah“. Čekání se připojí za poslední rozkaz, samo bez rozkazu přidat nejde.', at: act('wait:enemy_near', 'open:wait'), when: ord, done: s => has(s, 'wait_until') },
      ATTACK('Přidej „⚔ Útok“. Na ten přijde řada, až čekání skončí.'),
      { t: 'Spletl ses? „↶ Zpět“ odebere poslední rozkaz. Když je za ním čekání, zmizí i s ním. Zkus to: odeber útok.', at: act('undo'), when: ord, done: s => !has(s, 'engage') },
      ATTACK('Výborně. Dej jim „⚔ Útok“ znovu.'),
      FIGHT('Sjeď dolů. V „Rozkazech“ vidíš celou řadu, kroky oddělují šipky. „Nemá rozkaz/drží“ na konci je to, co přijde, až všechno splní. Do boje!'),
      { t: 'Řada se plní sama. Když je nepřítel skoro na dosah, přejdou k útoku, i kdyby zrovna nebyla pauza.', when: boj, stay: true, next: true },
      SHOUT(1, 'V pauze velíš jen sobě. Teď ale chceme změnit rozkazy všem. Sjeď dolů, ťukni na 📣 a potvrď to druhým ťuknutím.'),
      MAP1,
      { t: '„⏭ Přeskočit pokyn“ vynechá to, co zrovna dělají, a pokračuje se dalším krokem. Hodí se, když čekají zbytečně dlouho.', at: act('skip'), next: true, when: tym(1) },
      ALL('Zkusíme rozkaz úplně změnit. Označ všechny.', tym(1)),
      { t: '„✂ Zahodit dosavadní“ smaže označeným všechny rozkazy. Ťukni na něj.', at: act('fresh'), when: tym(1), done: s => s.plan.cut.length > 0 },
      { t: 'Smazal jsi je omylem? „↶ Zpět“ je vrátí, když máš označené všechny, nebo nikoho. Teď je ale nech smazané.', next: true, when: tym(1), done: s => has(s, 'engage') },
      ATTACK('Nemají rozkaz, takže by jen stáli. Dej jim „⚔ Útok“. Ten sám nikdy neskončí, stejně jako „Drž“ a „Jít za…“.', tym(1)),
      ON(1, 'Hotovo. Sjeď dolů, zkontroluj „Rozkazy“ a pokračuj.'),
    ] },
  { id: 'formace', sec: 'rozkazy', name: 'Formace', about: 'Proč držet spolu, kdo jde v čele a jak si z formace na chvíli odskočit.', size: 3, seed: 3025, rhythm: 'solo', easy: 0.55, ours: ['tate', 'naginata', 'jari'], foes: [[-6, -13, 'katana', 90, 14], [0, -14, 'jari', 90, 14], [6, -13, 'katana', 90, 14]],
    brief: 'Pohromadě jste silnější. Vyzkoušej si klín.', intel: ['Takeda: „Když jdeme spolu, nikdo z nás nestojí proti přesile sám.“'],
    end: ['Formace dojde k nepříteli pohromadě. První udeří ten v čele a ostatní mu hned pomůžou.', 'Rozkaz dostane celá formace, jde za tím, kdo je v čele.', 'Utvořit, změnit nebo rozpustit formaci je taky pokyn v řadě. Za „Útokem“ nebo „Drž“ na něj dojde, až je přeskočíš.', 'Klín na útok, zástup na úzká místa, řada na obranu. Vlastní tvar a místa nastavíš v „⛶ Okně formace“.'],
    steps: [
      { t: 'Když jde každý sám, doběhnou k nepříteli po jednom. Formace dojde pohromadě: první udeří ten v čele a ostatní mu hned pomůžou.', next: true, when: look },
      START, MAP,
      ALL('Označuj v pořadí, v jakém mají jít: první označený bude v čele. Velitel má štít, takže začni jím. Označ všechny tři.'),
      { t: 'Otevři „Formace“ a vyber Klín.', at: act('wedge', 'open:form'), when: ord, done: s => forms(s).length > 0 },
      { t: '„− blíž“ a „+ dál“ mění rozestupy. Blíž u sebe projdou užším místem, dál od sebe obsadí víc místa. Zkus je změnit.', at: act('wider', 'open:form'), next: true, when: ord, done: s => forms(s).some(f => f.spacing !== 1.7) },
      { t: 'Ťukni na mapu, kam má formace dojít. Nejdřív se seřadí, teprve potom vyrazí.', when: ord, done: s => has(s, ...go) },
      FIGHT('Sjeď dolů. V „Rozkazech“ je úkol jen u toho v čele, ostatní „jdou s formací“. Do boje!'),
      { t: 'Zlatý kroužek má ten v čele. Když padne, převezme vedení další.', when: boj, stay: true, next: true },
      SHOUT(1, 'Teď pošleme Takedu na chvíli stranou. Jiným než sobě zavelíš jen přes 📣. Sjeď dolů, ťukni na něj a potvrď to druhým ťuknutím.'),
      MAP1,
      { t: 'Z formace si jde na chvíli odskočit. Zruš označení, označ jen Takedu a ťukni na mapu. Dojde tam sám a pak se vrátí na své místo.', at: mark(['takeda']), when: tym(1), done: s => all(s).some(q => go.includes(q.type) && formationOf(s.sim, s.plan, squadOf(s.sim, s.plan, q.id))?.order[0] !== q.id) },
      { t: 'Natrvalo ho oddělí „Oddělit“ a celou formaci zruší „Rozpustit“. Oboje najdeš pod „Formace“.', at: act('disband', 'open:form'), next: true, when: tym(1) },
      ON(1, 'Sjeď dolů, potvrď to a sleduj, jak si odskočí a vrátí se.'),
      ON(2, 'Další pauza, zase jen pro tebe. 📣 ti zbývá ještě dvakrát. Nechceš nic měnit? Sjeď dolů a pokračuj.'),
    ] },
  { id: 'oddily', sec: 'rozkazy', name: 'Oddíly a „Jít za…“', about: 'Rozděl pět lidí na dvě skupiny a nech jednu jít za druhou.', size: 5, seed: 20, rhythm: 'solo', easy: 0.55, ours: ['tate', 'katana', 'jari', 'naginata', 'katana'], foes: [[-7, -13, 'katana', 80, 15], [-3, -14, 'jari', 80, 15], [1, -14, 'katana', 80, 15], [5, -13, 'naginata', 80, 18], [9, -13, 'katana', 80, 18]],
    brief: 'Pět na pět. Rozděl své lidi na dvě skupiny.', intel: ['Sanada: „Je nás pět. Rozděl nás na dvě skupiny, ať nestojíme všichni na jednom místě.“'],
    end: ['Oddíl je skupina, kterou označíš jedním ťuknutím na její písmeno.', '„Jít za…“ samo nikdy neskončí. Přeskoč ho, zruš ho, nebo za něj dej „Čekat“.', 'Každá formace má svůj vlastní oddíl. V „Rozkazech“ vidíš vlevo, jak se oddíly postupně změní: A → B.'],
    steps: [
      START, MAP,
      { t: 'Písmeno vlevo od jmen je oddíl. Zatím jsou všichni v oddílu A. Označ jen Sanadu a Kisa.', at: mark(['sanada', 'kiso']), when: ord, done: s => s.plan.sel.length === 2 },
      { t: 'Otevři „Oddíly“ a dej „+ nový oddíl“.', at: () => see('[data-act="move:new"]') ?? see('[data-act="open:squads"]'), when: ord, done: s => squad(s, 1).length > 0 },
      { t: 'Ťuknutím na písmeno označíš celý oddíl. Označ oddíl B.', at: act('squad:1'), when: ord, done: s => s.plan.sel.length > 0 && s.plan.sel.length === squad(s, 1).length && s.plan.sel.every(id => squadOf(s.sim, s.plan, id) === 1) },
      { t: 'Dej „Jít za…“, vyber oddíl A a potvrď to. Oddíl B půjde kousek za ním.', at: () => s1.plan.follow ? s1.plan.follow.who ? see('[data-act="followok"]') : see('[data-act="behind:0"]') : see('[data-act="follow"]'), when: ord, done: s => has(s, 'follow_group') },
      { t: 'Teď označ oddíl A.', at: act('squad:0'), when: ord, done: s => s.plan.sel.length > 0 && s.plan.sel.length === squad(s, 0).length && s.plan.sel.every(id => squadOf(s.sim, s.plan, id) === 0) },
      { t: 'Ťukni na mapu, kam má oddíl A dojít. Oddíl B půjde za ním sám.', when: ord, done: s => squad(s, 0).some(id => (s.plan.units[id] ?? []).some(q => go.includes(q.type))) },
      FIGHT('Sjeď dolů. V „Rozkazech“ má oddíl B „jde za oddílem A“. Do boje!'),
      { t: 'Oddíl B drží odstup a jde všude za oddílem A. Nemusíš mu nic znovu zadávat.', when: boj, stay: true, next: true },
      SHOUT(1, 'Teď je pošleme do útoku všechny, a na to je 📣. V pětici ho máš čtyřikrát za bitvu. Sjeď dolů a ťukni na něj dvakrát.'),
      MAP1,
      { t: 'Označ „Všichni“ a dej „⚔ Útok“. Přidá se každému za to, co už má.', at: () => s1.plan.sel.length === live(s1).length ? see('[data-act="attack"]') : see('[data-all]'), when: tym(1), done: s => has(s, 'engage') },
      { t: 'Jenže „Jít za…“ samo neskončí, takže by se oddíl B k útoku nedostal. Označ oddíl B a dej „⏭ Přeskočit pokyn“.', at: () => { const B = squad(s1, 1), l = s1.plan.sel; return l.length === B.length && l.every(id => B.includes(id)) ? see('[data-act="skip"]') : see('[data-act="squad:1"]'); }, when: tym(1), done: s => !squad(s, 1).some(id => (s.plan.units[id] ?? s.sim.byId[id].queue.slice(s.sim.byId[id].step)).some(q => q.type === 'follow_group')) },
      ON(1, 'Sjeď dolů, zkontroluj „Rozkazy“ a pokračuj.'),
      ON(2, 'V téhle pauze zase velíš jen sobě. 📣 si nech na chvíli, kdy bude potřeba.'),
    ] },
  { id: 'zbrane', sec: 'boj', name: 'Zbraně a střelci', about: 'Co která zbraň umí, kam patří štít a jak použít lukostřelce.', size: 3, seed: 3498, easy: 0.55, ours: ['katana', 'naginata', 'jari'], foes: [[-6, -14, 'jumi', 70, 30], [0, -14, 'katana', 90, 10], [6, -13, 'jari', 90, 10]],
    brief: 'Každá zbraň je dobrá na něco jiného. Vyber svým lidem výbavu.', intel: ['Hattori: „Ten vlevo má luk, na otevřeném poli nás bude ostřelovat.“'], ask: true,
    end: ['Štít Tate zepředu ubere 40 % z každé rány, i ze střely. Patří dopředu.', 'Dlouhé zbraně (Nagae-jari, Jari) udeří první. Silné (Kanabó, Ó-dači) jsou pomalé.', 'Šíp z luku letí obloukem. Mušketa Teppó střílí rovně, zastaví ji balvan i kopec, a dlouho se nabíjí.'],
    steps: [
      { t: 'Pod 🗡 nahoře je popis všech zbraní. Otevři ho, prohlédni si je a okno zase zavři.', at: () => see('#arms'), next: true, when: look, done: s => s.arms },
      { ...START, t: 'Od teď jsou bitvy normální: přijdou i otázky. Přečti si hlášení a ťukni na „Vydat první rozkaz“.' },
      { t: 'Před bitvou můžeš zbraně vyměnit. Otevři „Výbava“.', at: () => see('#gearBox summary'), when: ord, done: s => s.gear },
      { t: 'Dej Veliteli Tate. Štít zepředu ubere 40 % z každé rány, i ze střely. Sám ale útočí slabě, takže patří dopředu.', at: () => see('[data-w="velitel"]'), when: ord, done: s => live(s).some(id => s.sim.byId[id].weapon === 'tate') },
      { t: 'A Hattorimu dej Jumi, tedy luk. Střelec si drží odstup a střílí zdálky.', at: () => see('[data-w="hattori"]'), when: ord, done: s => live(s).some(id => WEAPONS[s.sim.byId[id].weapon].ranged) },
      MAP,
      { t: 'Označ Velitele a Takedu, ťukni na mapu před ně a přidej „⚔ Útok“. Půjdou dopředu a nepřátele zaměstnají.', at: mark(['velitel', 'takeda'], () => has(s1, ...go) ? see('[data-act="attack"]') : null), when: ord, done: s => all(s).some(q => q.type === 'engage' && !WEAPONS[s.sim.byId[q.id].weapon].ranged) },
      { t: 'Zruš označení, označ Hattoriho a dej mu jen „⚔ Útok“. Místo, odkud dostřelí, si najde sám.', at: mark(['hattori'], act('attack')), when: ord, done: s => all(s).some(q => q.type === 'engage' && WEAPONS[s.sim.byId[q.id].weapon].ranged) },
      FIGHT(),
      { t: 'Šíp letí obloukem přes hlavy, balvan ho zastaví jen těsně u cíle. Kdo jde přímo na lukostřelce, toho trefí skoro vždycky.', when: boj, stay: true, next: true },
      ASK(),
      { t: 'Mušketa Teppó střílí rovně, takže ji zastaví balvan i kopec, a dlouho se nabíjí. Hned po výstřelu je nejlepší chvíle vyběhnout.', next: true, when: pz(2) },
      ON(2, 'Velíš jen sobě, ostatní plní, co mají. Když se nic nepokazilo, sjeď dolů a pokračuj.'),
    ] },
  { id: 'kryty', sec: 'boj', name: 'Balvany, keře a léčky', about: 'Schovej se před střelami a udeř z úkrytu.', size: 3, seed: 122, easy: 0.5, ours: ['katana', 'naginata', 'jari'], foes: [[-9, -15, 'teppo', 60, 40], [1, -14, 'katana', 90, 12], [6, -13, 'katana', 90, 12]],
    brief: 'Nepřítel má mušketu. Nech ho přijít k sobě.', intel: ['Takeda: „Jeden má mušketu. Na otevřeném poli bych před ní nestál.“'], ask: true,
    end: ['Za balvanem tě přímá střela nezasáhne. Kdo se za něj schová, obchází ho pomalu v podřepu, aby zůstal krytý před nejbližším střelcem, o kterém víte.', 'Kdo udeří z keře, zraní o 60 % víc a nepřítele na chvíli zaskočí. Nesmí ho ale nikdo do 20 metrů vidět zalézat.', 'Střelec schovaný v keři nestřílí, a když z něj vystřelí, prozradí se.'],
    steps: [
      START, MAP,
      { t: 'Proti přímým střelám pomáhá balvan. Označ Hattoriho a dej „🪨 Schovat za úkryty u nás“.', at: mark(['hattori'], act('rocks')), when: ord, done: s => has(s, 'take_cover') },
      { t: 'V keři tě není vidět. Zruš označení, označ Takedu a ťukni na mapě na keř, který má hned vedle sebe vpravo.', at: mark(['takeda']), when: ord, done: s => has(s, 'hide_in_bush') },
      { t: 'Návnada budeš ty. Zruš označení, označ Velitele a dej „✋ Drž“. Nepřátelé půjdou za tebou a ostatní je překvapí.', at: mark(['velitel'], act('hold')), when: ord, done: s => all(s).some(q => q.type === 'hold_position' && q.guard) },
      FIGHT(),
      { t: 'Kdo zaútočí z keře, zraní o 60 % víc a nepřítele na chvíli zaskočí. Když tě ale nepřítel do 20 metrů viděl zalézat, ví o tobě.', when: boj, stay: true, next: true },
      ASK(),
      { t: 'Hattori je vždycky na té straně balvanu, kam střelec nevidí. Když se střelec přesune, Hattori se v podřepu pomalu posune taky. Rychlý střelec ho ale obejít stihne.', next: true, when: pz(2) },
      { t: 'Schovávat se umí i nepřítel. Když tušíš, že v keři někdo je, použij „❗ Tady je nepřítel“. Tvoji lidé pak budou ve střehu.', at: act('spot'), next: true, when: pz(2) },
      { t: 'Střelec může do podezřelého keře i naslepo vystřelit: „🏹 Vystřelit do porostu“.', at: act('shoot'), next: true, when: pz(2) },
      ON(2, 'Sjeď dolů a pokračuj. Nepřátelé teprve přijdou, tak jen čekejte v úkrytech. Ozvu se, až zbude mušketýr.'),
      { t: 'Zbyl už jen mušketýr. Drží si odstup a střílí, takže musíte vy za ním. Sjeď dolů, ťukni na 📣 a potvrď to druhým ťuknutím.', at: () => see('#shout'), when: end('solo'), late: true, done: s => s.kind === 'team' },
      { ...MAP, t: 'Ťukni zase na „Klikat na mapě“.', when: end('team'), late: true },
      ALL('Označ všechny.', end('team')),
      { t: '„Drž“ samo neskončí, útok by čekal až za ním. Dej proto nejdřív „✂ Zahodit dosavadní“.', at: act('fresh'), when: end('team'), done: s => s.plan.cut.length > 0 },
      ATTACK('A teď „⚔ Útok“. Hned po výstřelu mušketa dlouho nabíjí, to je vaše chvíle.', end('team')),
      { t: 'Sjeď dolů, zkontroluj „Rozkazy“ a pokračuj.', at: sure, when: end('team'), done: s => s.phase !== 'pause' },
    ] },
  { id: 'obchvat', sec: 'boj', name: 'Obchvat do zad', about: 'Jedna skupina nepřítele zdrží, druhá ho obejde.', size: 5, seed: 1593, easy: 0.5, ours: ['tate', 'jari', 'naginata', 'katana', 'wakizasi'], foes: [[-5, -12, 'katana', 80, 1], [-1, -13, 'jari', 80, 1], [2, -12, 'katana', 80, 1], [5, -13, 'naginata', 80, 1], [-3, -15, 'katana', 80, 4]],
    brief: 'Zepředu se jich drž, a zezadu udeř.', intel: ['Kiso: „Mám krátký meč a běhám nejrychleji. Pošli mě dokola.“'], ask: true,
    end: ['Rána do zad zraní o 35 % víc.', '„🏃 Bez boje na místo“ se hodí na obchvat i na ústup: cestou se nezastavují u každého nepřítele.', 'Nejdřív musí mít nepřítel vpředu s kým bojovat, teprve potom obcházej.'],
    steps: [
      { t: 'Nepřítel je nejsilnější zepředu. Rána do zad zraní o 35 % víc. Proto se rozdělíme: jedni ho zdrží, druzí ho obejdou.', next: true, when: look },
      START, MAP,
      { t: 'Označ Velitele, Hattoriho a Takedu. Ti nepřítele zdrží.', at: mark(['velitel', 'hattori', 'takeda']), when: ord, done: s => s.plan.sel.length === 3 },
      { t: 'Udělej z nich řadu: „Formace“ a Řada. Řada je dobrá na obranu.', at: act('line', 'open:form'), when: ord, done: s => forms(s).length > 0 },
      { t: 'Dej jim „✋ Drž“. Bráněné místo zůstane uprostřed nich: smějí se kolem něj pohybovat, ale neodejdou.', at: act('hold'), when: ord, done: s => all(s).some(q => q.type === 'hold_position' && q.guard) },
      { t: 'Zruš označení a označ zbylé dva: Sanadu a Kisa.', at: mark(['sanada', 'kiso']), when: ord, done: s => s.plan.sel.length === 2 && s.plan.sel.every(id => ['sanada', 'kiso'].includes(id)) },
      { t: 'Schovej je za řadu: ťukni na mapu kousek za ni, na tu stranu, kde nepřítel není.', when: ord, done: s => has(s, ...go) },
      { t: 'Ať nevyrazí moc brzy. Otevři „Čekat“, napiš 6 sekund a dej „+ Přidat“. Nepřítel se mezitím pustí do tvé řady.', at: () => see('.secs') ?? see('[data-act="open:wait"]'), when: ord, done: s => has(s, 'wait_until') },
      { t: 'Teď zapni „🏃 Bez boje na místo“ a ťukni na mapu vpravo před řadu, kudy mají nepřítele obejít. Cestou se nebudou s nikým zastavovat.', at: () => s1.plan.quiet ? null : see('[data-act="quiet"]'), when: ord, done: s => all(s).some(q => q.peace) },
      ATTACK('A nakonec „⚔ Útok“. Až doběhnou, vpadnou nepříteli do boku nebo do zad.'),
      FIGHT(),
      { t: 'Řada drží a dva čekají, až se do ní nepřítel pustí. Potom vyrazí dokola.', when: boj, stay: true, next: true },
      ASK(),
      ON(2, 'Teď stačí pokračovat. Kdyby to řada nestíhala, zavelej přes 📣 a obchvat urychli tlačítkem „⏭ Přeskočit pokyn“.'),
    ] },
  { id: 'zkouska', sec: 'velitel', name: 'Zkouška velitele', about: 'Celá bitva podle tebe. Rádce jen dohlíží na tvůj plán.', size: 5, seed: 564, easy: 0.75, foes: [[-7, -13, 'katana', 100, 6], [-3, -14, 'jari', 100, 6], [1, -14, 'tate', 100, 6], [5, -13, 'jumi', 80, 25], [9, -13, 'naginata', 100, 14]], ours: ['tate', 'jumi', 'jari', 'naginata', 'katana'],
    brief: 'Opravdová bitva s malou úlevou. Ukaž, co ses naučil.', intel: ['Takeda: „Je jich pět a jeden má luk.“', 'Sanada: „Ten s lukem stojí vpravo.“'], ask: 'zkouska',
    end: ['Po opravdové bitvě dostaneš známku za Paměť a za Logiku a podle výsledku body cti.', 'Logiku hodnotí jen AI. Zapneš ji v Nastavení (⚙), klíč ke Gemini je zdarma.', 'Bitvu nemusíš dohrát najednou, hra tě vrátí na stejné místo.', 'S kamarády hraješ v režimech Proti hráči a Turnaj hráčů. Paměť si procvičíš i v Minihrách.'],
    steps: [
      { t: 'Tohle je zkouška. Nebudu tě vést krok za krokem, jen ohlídám, jestli má tvůj plán všechno důležité.', next: true, when: look },
      { ...START, t: 'Přečti si hlášení, zeptám se tě na něj. Rozmysli si plán a dej „Vydat první rozkaz“.' },
      { t: s => `Dobrý plán má: ${forms(s).length ? '✅' : '⬜'} formaci, ${has(s, 'wait_until') ? '✅' : '⬜'} čekání na správnou chvíli, ${has(s, 'engage') ? '✅' : '⬜'} útok. Není to povinné. Až budeš spokojený, dej „Do boje“.`, when: ord, done: s => s.phase === 'fight' },
      { t: 'Otázky a pauzy jen za sebe se teď střídají jako v opravdové bitvě. Hodně štěstí!', when: boj, stay: true, next: true },
      ASK('Odpověz z hlavy. Když nevíš, dej „Nevím“.'),
    ] },
];
// Poslední stav hry, aby se podle něj dalo rozsvěcet i v „at“
let s1 = null;
export const watch = s => { s1 = s; };
export const lessonOf = id => LESSONS.find(l => l.id === id) ?? LESSONS[0];
export const after = id => LESSONS[LESSONS.findIndex(l => l.id === id) + 1] ?? null;
// Otázky na hlášení; odpověď se pozná ve všech vestavěných jazycích
const THREE = /3|\b(tri|traja|troj|trem|three|drei|tres|trois|tre|trzy|trzech)/, FIVE = /5|\b(pet|peti|pat|patero|piat|five|funf|fünf|cinco|cinq|cinque|piec|pieciu)/;
export const QUESTIONS = {
  pamet: { question: 'Kolik nepřátel napočítal Takeda? A na které straně stojí podle Hattoriho jejich lučištník?', answer: 'Tři nepřátelé, lučištník stojí vlevo.', points: [{ label: 'počet nepřátel', yes: THREE }, { label: 'strana', yes: /vlev|nalev|\blev|vlav|nalav|\blav|left|link|izquierd|gauche|sinistr|esquerd/ }] },
  zbrane: { question: 'Jakou zbraň má podle Hattoriho nepřítel vlevo?', answer: 'Luk.', points: [{ label: 'zbraň', yes: /\bluk|jumi|yumi|strelec|lucist|\bbow|archer|bogen|\barc|lucnik/ }] },
  kryty: { question: 'Před jakou zbraní varoval Takeda?', answer: 'Před mušketou.', points: [{ label: 'zbraň', yes: /musk|teppo|pusk|\bgun|gewehr|rifle/ }] },
  obchvat: { question: 'Kdo z tvých lidí běhá nejrychleji? A jakou má zbraň?', answer: 'Kiso, má krátký meč.', points: [{ label: 'jméno', yes: /kiso|\bkis(a|u|ovi|em)\b/ }, { label: 'zbraň', yes: /kratk|wakiz|\bmec|sword|schwert|kurz|short/ }] },
  zkouska: { question: 'Kolik je nepřátel podle Takedy? A na které straně stojí podle Sanady ten s lukem?', answer: 'Pět nepřátel, ten s lukem stojí vpravo.', points: [{ label: 'počet nepřátel', yes: FIVE }, { label: 'strana', yes: /vprav|naprav|\bprav|right|recht|derech|droit|destr|direit/ }] },
};
