// Tažení bez AI: šest uzlů a konec. Řádky, stopy i volby se řídí tím, co hráč rozhodl dřív.
// cond: 'win' | 'loss' | 'flag:x' | '!flag:x' (spojují se mezerou = musí platit vše)
export const CHAPTERS = ['Popel ve vesnici', 'Cesta do hor', 'Zima před hradem'];
// osnova společná pro hru i pro AI: velikost bitvy, místo a o co v uzlu jde
export const OUTLINE = [
  { chapter: 1, size: 3, theme: 'ryze', goal: 'Klan Kurogane vypálil vesnici a odvezl rýži. Rozhodnout, jak na lupiče.' },
  { chapter: 1, size: 3, theme: 'sakura', goal: 'Po první bitvě: co se zajatcem nebo se ztracenou stopou, a kudy do hor.' },
  { chapter: 2, size: 5, theme: 'bambus', goal: 'Klášter v bambusech, mniši nechtějí krveprolití. Kurogane je blízko.' },
  { chapter: 2, size: 3, theme: 'podzim', goal: 'Kupec, který obchoduje s oběma stranami, prodává tajemství.' },
  { chapter: 3, size: 5, theme: 'zima', goal: 'Před hradem dochází jídlo a Takeda s Hattorim se neshodnou.' },
  { chapter: 3, size: 10, theme: 'sakura', goal: 'Brána hradu, tváří v tvář pánu klanu Kurogane. Rozhodující bitva.' },
];
const o = (label, text, honor, style, battle, more = {}) => ({ label, text, honor, style, battle, trust: {}, ...more });

export const CAMPAIGN = [
  { title: 'Popel ve vesnici', mood: 'soumrak', props: ['trosky', 'ohniste', 'vuz', 'sudy'], npcs: [{ id: 'n1', name: 'Oharu', role: 'rolnice' }],
    lines: [['vypravec', 'Vesnice Mizuno ještě doutná. Mezi trámy stojí jediná žena a drží prázdný džber.'], ['n1', 'Přišli za soumraku. Odvezli rýži z celého roku a sýpku zapálili.'], ['velitel', 'Poznala jsi jejich znak?'], ['n1', 'Tři šupiny. Klan Kurogane. Vedl je člověk s jizvou přes levé obočí, říkali mu Rin.'],
      ['takeda', 'Vozy s rýží jsou pomalé. Když vyrazíme hned, máme je do setmění!'], ['hattori', 'Unavení muži v neznámých polích… A tady ještě hoří dvě chalupy.'], ['n1', 'Můj děda se schoval ve studni. Prosím.']],
    clues: [{ name: 'Koleje vozů', text: 'Tři vozy. Prostřední má prasklé kolo, stopa se u něj chvěje. Vedle šli jezdci pěšky, unavení.', gives: 'zraneny' }, { name: 'Zahozená tabulka', text: 'Dřevěná tabulka se značkami hlídek. Někdo si zapisoval, kde bude stát jejich střelec.', gives: 'strelec' }, { name: 'Ohořelá sýpka', text: 'Zapálili ji zevnitř a až nakonec. Nespěchali, nikoho se nebáli.', gives: 'plan' }],
    question: 'Lupiči mají náskok a vesnice hoří. Co uděláš?',
    options: [o('Nejdřív uhasit vesnici', 'Děda Oharu je venku a dvě chalupy stojí. Kurogane mezitím dostali čas se připravit.', 10, 'cestny', { doctrine: 'kryti_a_palba', twist: 'pripraveni' }, { trust: { hattori: 8, takeda: -4 }, flag: 'mizuno' }),
      o('Vyrazit hned po stopách vozů', 'Doháníte je u polí. Nečekali vás tak brzy, ale tvoji muži jsou udýchaní.', -6, 'bezohledny', { doctrine: 'vypad', twist: 'unaveni' }, { trust: { takeda: 8, hattori: -4 } }),
      o('Počkat do noci a zaskočit je', 'V noci spí u vozů. Než se vzpamatují, jste mezi nimi.', -2, 'lstivy', { doctrine: 'drzeni_vysiny', twist: 'zaskoceni' }, { trust: { hattori: 3 } })] },

  { title: 'Rozcestí pod sakurami', mood: 'usvit', props: ['ohniste', 'lucerna', 'stan', 'stul'], npcs: [{ id: 'n1', name: 'Rin', role: 'zajatec', cond: 'win' }, { id: 'n2', name: 'Džinpači', role: 'posel' }],
    lines: [['vypravec', 'Muž s jizvou přes obočí klečí u ohně. Ruce má svázané, ale dívá se zpříma.', 'win'], ['vypravec', 'Ustoupili jste až pod sakury. Muži mlčí a převazují si rány.', 'loss'], ['n2', 'Pane, nesu zprávu od pana Širojamy. Do hor vedou dvě cesty: přes klášter, nebo přes staré doly.'], ['n1', 'Do dolů nechoďte. Genzó tam nechal zavalit strop. Tři dny práce, dvacet mrtvých horníků.', 'win'],
      ['takeda', 'A tomu máme věřit? Včera nám pálil vesnici.', 'win'], ['takeda', 'Byli připravení. Jako by věděli, kudy přijdeme.', 'loss'], ['n2', 'Oharu z Mizuno posílá rýžové koláčky. Prý za dědu.', 'flag:mizuno'], ['hattori', 'Zajatec, který mluví, má buď svědomí, nebo úkol.', 'win'], ['hattori', 'Porážka je taky zpráva. Teď víme, jak bojují.', 'loss'], ['n1', 'Mám v hradě sestru. Víc neřeknu.', 'win']],
    clues: [{ name: 'Rinův meč', text: 'Na jílci je vyrytý kvítek slivoně. Čepel je čistá, v bitvě ji nejspíš vůbec nepoužil.', gives: 'plan', cond: 'win' }, { name: 'Zlomený šíp', text: 'Vytažený z Hattoriho rukávu. Podle úhlu se dá odhadnout, odkud střílejí.', gives: 'strelec', cond: 'loss' }, { name: 'Poslova mapa', text: 'U cesty ke klášteru je křížkem označený porost. Džinpači tam prý „něco slyšel“.', gives: 'lecka' }, { name: 'Obvazy u ohně', text: 'Jeden z Kurogane utíkal a krvácel. Stopa míří na sever, k řece.', gives: 'zraneny' }],
    question: 'Další oddíl Kurogane drží rozcestí. Jak budeš pokračovat?',
    options: [o('Propustit Rina na čestné slovo', 'Rin se ukloní až k zemi. „Až budete u hradu, zeptejte se na slivoň.“ Pak zmizí mezi stromy.', 10, 'cestny', { doctrine: 'obchvat', twist: 'nic' }, { trust: { hattori: 5, takeda: -6 }, flag: 'rin', cond: 'win' }),
      o('Vyměnit Rina za zásoby', 'Kurogane dali dva pytle rýže a po Rinovi ani nevzdechli. Tvoji muži se konečně najedli.', -4, 'opatrny', { doctrine: 'kryti_a_palba', twist: 'odpocati' }, { trust: { takeda: 3 }, cond: 'win' }),
      o('Vzít vinu za porážku na sebe', 'Mluvíš krátce a před všemi. Takeda se poprvé od boje podívá vzhůru.', 8, 'cestny', { doctrine: 'obchvat', twist: 'nic' }, { trust: { takeda: 8, hattori: 6 }, cond: 'loss' }),
      o('Odpočinout si a doplnit síly', 'Den navíc udělal mužům dobře. Nepříteli ale taky.', 0, 'opatrny', { doctrine: 'drzeni_vysiny', twist: 'odpocati' }, { trust: { hattori: 4 }, cond: 'loss' }),
      o('Udeřit na rozcestí dřív, než se rozkoukají', 'Šli jste celou noc. Hlídka spí opřená o kopí.', -3, 'lstivy', { doctrine: 'vlny', twist: 'zaskoceni' }, { trust: { takeda: 4 } })] },

  { title: 'Klášter v bambusech', mood: 'mlha', props: ['lucerna', 'kameny', 'prapory', 'stul'], npcs: [{ id: 'n1', name: 'Rjókai', role: 'mnich' }, { id: 'n2', name: 'Kiso', role: 'vojak' }],
    lines: [['vypravec', 'Mlha je tak hustá, že zvon kláštera zní, jako by visel nad hlavou.'], ['n1', 'Vítejte. Odložte zbraně u lucerny, nebo zůstaňte před branou.'], ['velitel', 'Kurogane jdou za námi. Tvoje brána je nezastaví.'], ['n1', 'Včera tu byli. Nechali nám hedvábí a prosbu, abychom vás zdrželi do úplňku.'],
      ['n2', 'Jsem Kiso, pane. Pan Širojama posílá mě a ještě jednoho. Je nás teď pět.'], ['hattori', 'Mnich nám to řekl sám. Mohl mlčet.'], ['takeda', 'Taky mohl říct pravdu jen napůl.'], ['n1', 'Prosím o jediné: ať neteče krev uvnitř zdí. Co uděláte za nimi, je vaše karma.']],
    clues: [{ name: 'Balík hedvábí', text: 'Pod látkou je lísteček: „Do úplňku. Potom přijdeme z obou stran.“', gives: 'plan' }, { name: 'Pošlapaný bambus', text: 'Mladé výhonky jsou ohnuté směrem k porostu. Někdo tam zalezl a zpátky už nešel.', gives: 'lecka' }, { name: 'Vyhaslá lucerna', text: 'Mniši ji zhasínají, když v lese stojí cizí střelec. Rjókai k ní přikreslil šipku.', gives: 'strelec' }],
    question: 'Kde se jim postavíš?',
    options: [o('Odvést boj daleko od kláštera', 'Rjókai mlčky rozsvítí lucernu. Vycházíte do mlhy, kde vás Kurogane už čekají.', 10, 'cestny', { doctrine: 'kleste', twist: 'pripraveni' }, { trust: { hattori: 6 }, flag: 'klaster' }),
      o('Skrýt se za zdmi a nechat je přijít', 'Mniši odešli do hor. Zdi vás ochránily, ale zvon od té noci nezazněl.', -10, 'lstivy', { doctrine: 'vlny', twist: 'zaskoceni' }, { trust: { takeda: 3, hattori: -6 } }),
      o('Přijmout nocleh a vyrazit ráno', 'Rýžová kaše, ticho a osm hodin spánku. Ráno jsou Kurogane na kopcích.', 3, 'opatrny', { doctrine: 'drzeni_vysiny', twist: 'odpocati' }, { trust: { hattori: 3, takeda: -2 } })] },

  { title: 'Kupec se dvěma tvářemi', mood: 'soumrak', props: ['vuz', 'sudy', 'ohniste', 'lucerna'], npcs: [{ id: 'n1', name: 'Sóbei', role: 'kupec' }],
    lines: [['vypravec', 'Pod rudými javory stojí vůz se saké. Kupec se usmívá dřív, než vás pozná.'], ['n1', 'Prodávám vám. Prodávám jim. Žízeň nemá klan.'], ['hattori', 'A co prodáváš kromě saké?'], ['n1', 'Slova. Třeba to, které otevírá bránu hradu. Tenhle měsíc je to „bílý jeřáb“. Minulý to byl „černý havran“.'],
      ['takeda', 'Proč nám to říkáš zadarmo?'], ['n1', 'Protože vím, že za chvíli budete chtít něco dražšího. Kurogane jsou za tím kopcem.'], ['n1', 'A Rjókai o vás mluví hezky. To se u mnicha počítá.', 'flag:klaster'], ['n1', 'Slyšel jsem, že klášterní zvon mlčí. Špatná reklama, pánové.', '!flag:klaster']],
    clues: [{ name: 'Kupcova účetní kniha', text: 'Kurogane si objednali saké pro muže, kteří „leží a čekají“. A u toho kresba porostu.', gives: 'lecka' }, { name: 'Sudy na voze', text: 'Jeden sud je plný obvazů a mastí. Adresa: přední hlídka.', gives: 'zraneny' }, { name: 'Kupcův pes', text: 'Vrčí pořád stejným směrem. Sóbei mávne rukou: „Tam nemá rád toho s dlouhou ranou.“', gives: 'strelec' }],
    question: 'Sóbei nabízí obchod. Co mu odpovíš?',
    options: [o('Zaplatit mu, ať Kurogane opije', 'Sóbei zapřáhne a odjede k nim. Když přijdete, půlka z nich hledá svoje sandály.', -4, 'lstivy', { doctrine: 'vlny', twist: 'zaskoceni' }, { trust: { takeda: 5 } }),
      o('Odmítnout a varovat ho', '„Kdo prodává oběma, toho jednou oba navštíví.“ Kupec poprvé zvážní.', 6, 'cestny', { doctrine: 'prepad', twist: 'nic' }, { trust: { hattori: 5 } }),
      o('Zabavit mu vůz', 'Zásoby se hodí a muži se najedli. Zpráva o tom ale dorazí do hradu dřív než vy.', -12, 'bezohledny', { doctrine: 'kryti_a_palba', twist: 'odpocati' }, { trust: { hattori: -8, takeda: 2 }, flag: 'vuz' })] },

  { title: 'Hádka ve sněhu', mood: 'noc', props: ['ohniste', 'stan', 'prapory', 'stul'], npcs: [{ id: 'n1', name: 'Kiso', role: 'vojak' }, { id: 'n2', name: 'Oharu', role: 'rolnice', cond: 'flag:mizuno' }],
    lines: [['vypravec', 'Hrad Kurogane je vidět celý: čtyři světla, jedno zhasnuté. V táboře zbývá jídlo na dva dny.'], ['takeda', 'Zítra zaútočíme. Hladoví muži za tři dny nezvednou ani kopí.'], ['hattori', 'Zítra bude vánice. Půjdeme slepí proti lidem, kteří ten svah znají.'], ['n1', 'Muži se dívají na vás tři, pane. Čekají, kdo z nich měl pravdu.'],
      ['n2', 'Přivezla jsem rýži. Málo, ale celá Mizuno na ni přispěla.', 'flag:mizuno'], ['takeda', 'Po tom, co jsme ztratili, nemůžeme jen sedět!', 'loss'], ['hattori', 'Vyhráli jsme, protože jsme mysleli. Nezačínejme teď závodit.', 'win'], ['velitel', 'Dost. Rozhodnu já.']],
    clues: [{ name: 'Zhasnuté světlo', text: 'Čtvrtá věž je tmavá už druhou noc. Hattori tvrdí, že tam někdo leží ve tmě a dívá se dolů.', gives: 'lecka' }, { name: 'Stopy ve sněhu', text: 'Hlídka chodí po dvou a jeden za sebou táhne nohu.', gives: 'zraneny' }, { name: 'Kresba na stole', text: 'Kiso zakreslil, kudy Kurogane chodí pro dřevo a co z toho vyplývá.', gives: 'plan' }],
    question: 'Oba mají kus pravdy. Komu dáš za pravdu?',
    options: [o('Takedovi: útok za svítání', 'Takeda se ukloní a mlčky ostří kopí. Hattori kontroluje tětivy až do rána.', 0, 'bezohledny', { doctrine: 'kryti_a_palba', twist: 'unaveni' }, { trust: { takeda: 12, hattori: -8 } }),
      o('Hattorimu: počkat na vánici a jít s ní', 'Sníh schoval vaše stopy i hluk. Hlídka vás uviděla až na deset kroků.', 2, 'lstivy', { doctrine: 'drzeni_vysiny', twist: 'zaskoceni' }, { trust: { hattori: 12, takeda: -8 } }),
      o('Dát jim společný úkol', 'Pošleš je na průzkum spolu. Vrátí se promrzlí, a poprvé po týdnu se jeden druhému smějí.', 6, 'cestny', { doctrine: 'prepad', twist: 'nic' }, { trust: { takeda: 6, hattori: 6 } })] },

  { title: 'Brána Kurogane', mood: 'usvit', props: ['prapory', 'lucerna', 'kameny'], npcs: [{ id: 'n1', name: 'Genzó', role: 'velitel_nepritele' }, { id: 'n3', name: 'Strážný', role: 'nepritel' }],
    lines: [['vypravec', 'Sakury před hradem kvetou, jako by o válce nevěděly. Za tebou stojí devět mužů.'], ['n1', 'Tak ty jsi ten, kvůli komu mi dochází lidé.', 'win'], ['n1', 'Ty jsi ten, kdo přede mnou u svahu utíkal?', 'loss'], ['velitel', 'Přišel jsem pro rýži z Mizuno. A pro člověka, který ji dal vzít.'], ['n1', 'Rýže je snědená. Odejdi a nechám ti jméno.'],
      ['hattori', 'U postranní brány stojí jediný strážný. Čeká na heslo.'], ['takeda', 'Ať rozhodneš jakkoli, jdu první.'], ['n3', 'Heslo! A žádné vtipy, vystřídat mě mají až večer.'], ['hattori', 'Na hradbě někdo pověsil větvičku slivoně. To je Rinovo znamení.', 'flag:rin']],
    clues: [{ name: 'Větvička slivoně', text: 'Je k ní přivázaný proužek papíru: přesné místo, kde se skrývá Genzóův nejlepší muž.', gives: 'lecka', cond: 'flag:rin' }, { name: 'Zarostlá strouha', text: 'Vede od hradby do křoví. Tráva je čerstvě slehlá, ale jen jedním směrem.', gives: 'lecka', cond: '!flag:rin' }, { name: 'Praporky na hradbě', text: 'Jejich pořadí prozrazuje, co mají oddíly v plánu.', gives: 'plan' }, { name: 'Lesk na střeše', text: 'Slunce se na okamžik odrazilo od hlavně.', gives: 'strelec' }],
    question: 'Strážný čeká a Genzó se dívá. Co uděláš?',
    options: [o('Říct heslo „bílý jeřáb“', 'Závora zaskřípe. Než si Genzó všimne, stojíte na nádvoří.', 0, 'lstivy', { doctrine: 'kryti_a_palba', twist: 'zaskoceni' }, { flag: 'brana' }), o('Říct heslo „černý havran“', 'Strážný se zamračí a udeří do gongu. Tohle heslo platilo minulý měsíc.', -2, 'lstivy', { doctrine: 'kleste', twist: 'pripraveni' }),
      o('Vyzvat Genzóa čestně, před branou', 'Genzó tasí a jeho muži udeří štíty o zem. Dneska se nikdo neschovává.', 12, 'cestny', { doctrine: 'vypad', twist: 'nic' }, { trust: { takeda: 6, hattori: 4 } })] },
];

export const ENDINGS = [
  { id: 'cest', when: s => s.honor >= 65 && s.wins >= 3, title: 'Dvě lucerny', mood: 'usvit', props: ['lucerna', 'ohniste', 'prapory'], npcs: [{ id: 'n1', name: 'Oharu', role: 'rolnice' }, { id: 'n2', name: 'Rjókai', role: 'mnich' }],
    lines: [['vypravec', 'V Mizuno stojí nová sýpka. Nad dveřmi visí dvě lucerny: jedna za živé, jedna za mrtvé.'], ['n1', 'Děda říká, že jste první samuraj, který si umyl misku sám.'], ['n2', 'Zvon zase zvoní. Prý trochu jinak než dřív.'], ['takeda', 'A teď? Půjdeme domů?'], ['velitel', 'Teď si zapamatujeme, jak to bylo. To je ta těžší část.']] },
  { id: 'stin', when: s => s.honor < 45, title: 'Prázdná síň', mood: 'noc', props: ['lucerna', 'stul'], npcs: [{ id: 'n1', name: 'Sóbei', role: 'kupec' }],
    lines: [['vypravec', 'Síň hradu patří tobě. Je v ní zima a nikdo do ní nechodí, pokud nemusí.'], ['n1', 'Gratuluji, pane. Heslo pro příští měsíc už taky prodávám.'], ['hattori', 'Lidé z vesnic přecházejí na druhou stranu cesty, když nás vidí.'], ['velitel', 'Dostali jsme všechno, pro co jsme přišli.'], ['hattori', 'Ano. Právě to mě děsí.']] },
  { id: 'cesta', when: () => true, title: 'Cesta pokračuje', mood: 'soumrak', props: ['ohniste', 'stan', 'vuz'], npcs: [{ id: 'n1', name: 'Džinpači', role: 'posel' }],
    lines: [['vypravec', 'Válka s Kurogane skončila tak, jak války končívají: jeden den se prostě nebojovalo.'], ['n1', 'Pan Širojama děkuje. A ptá se, jestli máte ještě síly.'], ['takeda', 'Síly ano. Boty ne.'], ['hattori', 'Některá rozhodnutí bych dnes udělal jinak.'], ['velitel', 'Já taky. Proto si je pamatuju.']] },
];
