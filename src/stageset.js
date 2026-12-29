// Slovník scének: nálady, role a rekvizity. Bez 3D, aby ho mohl číst i příběh a testy.
export const MOODS = {
  usvit: { sky: '#d9a48c', near: 14, far: 70, hemi: ['#ffe0cc', 1.35], sun: ['#ffc08a', 1.5], fire: 5 },
  den: { sky: '#c9c3a8', near: 22, far: 85, hemi: ['#fff2dc', 1.6], sun: ['#fff0d0', 1.6], fire: 3 },
  soumrak: { sky: '#8a5a4a', near: 12, far: 62, hemi: ['#e8b49a', 1.05], sun: ['#ff9a5c', 1.2], fire: 14 },
  noc: { sky: '#1c2236', near: 9, far: 46, hemi: ['#7f90c4', 0.75], sun: ['#9db4e8', 0.55], fire: 26 },
  mlha: { sky: '#a9aca4', near: 4, far: 26, hemi: ['#dfe3dc', 1.35], sun: ['#f0ead8', 0.5], fire: 9 },
};
export const ROLES = {
  mnich: { civil: true, helmet: 'lysy', armor: '#a8672c', lace: '#5a3a22' }, rolnik: { civil: true, helmet: 'kasa', hat: '#b89a5e', armor: '#5e6b52', lace: '#b9a988' }, rolnice: { civil: true, helmet: 'vlasy', armor: '#7b4a55', lace: '#d8c4a0' },
  posel: { civil: true, helmet: 'celenka', armor: '#3f5470', lace: '#e6dcc4' }, kupec: { civil: true, helmet: 'vlasy', armor: '#4a3a62', lace: '#e0b45a' }, starec: { civil: true, helmet: 'vlasy', hair: '#c9c4ba', armor: '#6a6252', lace: '#3a2a1e' },
  zajatec: { helmet: 'celenka', armor: '#2d2a2a', lace: '#6d7f95' }, vojak: { helmet: 'kasa', armor: '#7d2429', lace: '#e0b45a', weapon: 'jari' }, nepritel: { helmet: 'kabuto', armor: '#242a36', lace: '#6d7f95', weapon: 'katana' },
  velitel_nepritele: { helmet: 'rohata', crest: 'rohy', armor: '#1b1d26', lace: '#9e1b24', back: 'plast', mon: 'supiny', monColor: '#aab4c4', weapon: 'odaci' }, zena_bojovnice: { helmet: 'celenka', armor: '#35514c', lace: '#f0a0b6', weapon: 'naginata' },
};
// kulisy: klíč → popis pro AI (tvary jsou v pieces.js)
export const PROPS = { ohniste: 'ohniště', pochoden: 'pochodeň', stan: 'vojenský stan', jurta: 'plátěná ohrada velitelství', prapory: 'naše prapory', prapory_nepritel: 'prapory Kurogane', lucerna: 'kamenná lucerna', lampiony: 'šňůra lampionů', stul: 'stolek s mapou', vuz: 'vůz s pytli', sudy: 'sudy saké', bedny: 'bedny', truhla: 'truhla', stojan: 'stojan s kopími', drevo: 'hranice dřeva',
  trosky: 'kouřící trosky', dum_horici: 'hořící dům', dum: 'venkovský dům', stanek: 'tržní stánek', studna: 'studna', plot: 'plot', snopy: 'snopy rýže', strasak: 'strašák', kun: 'osedlaný kůň', chram: 'chrámová síň', pagoda: 'pagoda', zvon: 'velký zvon', socha: 'kamenný Buddha', jizo: 'sošky džizó', hroby: 'hroby', torii: 'brána torii', oltar: 'oltář se svíčkami',
  brana: 'brána hradu', hradba: 'kus hradby', ochoz: 'hradba s ochozem, na které stojí obránci', vez: 'hradní věž', palisada: 'palisáda', most: 'obloukový most', voda: 'jezírko', lod: 'člun', rohoz: 'rohož s čajem', paravan: 'malovaný paraván', sakura: 'sakura', javor: 'javor', borovice: 'borovice', bambusy: 'bambusy', suchy_strom: 'suchý strom', skala: 'velká skála', kameny: 'kameny' };
// pozadí: hotové složení daleko za herci, ať scéna není prázdná
export const BACKDROPS = { vesnice: 'vesnice s domy a ploty', vypalena: 'vypálená hořící vesnice', tabor: 'vojenský tábor', hrad: 'hradby, brána a věž', klaster: 'chrám, zvon a pagoda', les: 'hustý les', trh: 'tržiště s lampiony', reka: 'břeh s mostem a čluny', hrbitov: 'hřbitov u borovic', pole: 'rýžová pole se snopy', skaly: 'skalní soutěska', sin: 'vnitřek hradní síně (interiér)' };
const list = t => t.split('|').map(q => { const [key, x, y, turn = 0, size = 1] = q.trim().split(' '); return { key, at: [+x, +y], turn: +turn, size: +size }; });
export const BACK = {
  vesnice: list('dum -6.5 11 25|dum 0.5 14 -5 1.1|dum 7 11.5 -30|dum -12 15 15|dum 12.5 15.5 -20|plot -3 9.5 8|plot 3.6 10 -6|studna 3.5 8.2|snopy -9.5 8.5|javor 10 9'),
  vypalena: list('dum_horici -6 11 20|dum_horici 6.5 12 -25|trosky 0.5 10.5 10 1.4|dum 12.5 16 -20|dum_horici -13 16 10|trosky -10 8 40|suchy_strom 3.3 9|plot 9.5 8.5 -20'),
  tabor: list('stan -7 9.5 20 1.2|stan -3 12 5 1.2|jurta 2 11 -5 1.2|stan 7 10 -20 1.2|prapory -4.8 8.5 0 1.2|prapory 4.8 8.8 0 1.2|stojan 9.5 7.5 -30|pochoden -9 7|pochoden 6 7|kun -10.5 9 30'),
  hrad: list('brana 0 13.5 0 1.25|hradba -9.5 14 6 1.25|hradba 9.5 14 -6 1.25|vez -8.5 20 0 1.4|hradba -15.5 13 14 1.25|hradba 15.5 13 -14 1.25|prapory_nepritel -4.6 10 0 1.3|prapory_nepritel 4.6 10 0 1.3|pochoden -2.6 10.5 0 1.3|pochoden 2.6 10.5 0 1.3'),
  klaster: list('chram 0.5 14 0 1.15|pagoda -9.5 16 10 1.25|zvon 7.5 10.5 -15 1.2|torii -5 9.5 12 1.1|lucerna -2.3 9|lucerna 3.2 9|borovice 11.5 13 0 1.4|socha -8 9 20 1.2'),
  les: list('borovice -8 9 0 1.5|borovice -4.5 12 0 1.7|javor -1 10.5 0 1.4|borovice 2.5 13 0 1.8|javor 5.5 10 0 1.5|borovice 9 11.5 0 1.6|skala -11 13|borovice 12.5 14 0 1.8|kameny 3.2 8 0 1.3|borovice -13 10 0 1.6'),
  trh: list('stanek -6.5 8.5 20 1.15|stanek -2.5 10.5 6 1.15|stanek 2.8 10.5 -6 1.15|stanek 7 8.5 -20 1.15|lampiony -4.5 7.6 5 1.2|lampiony 4.5 7.6 -5 1.2|dum -9 14.5 15|dum 0 16 0 1.1|dum 9 14.5 -15|bedny 9.8 8'),
  reka: list('voda 0 11.5 0 1.7|most 4.5 11 90 1.5|lod -4 9.6 12 1.1|lod -7.5 11.5 -10|borovice -10.5 14 0 1.6|sakura 9.5 12 0 1.6|dum 1 18 0 1.1|kameny -2 8.3|lucerna 7.4 8.3'),
  hrbitov: list('hroby -5 9 8 1.2|hroby 0 11 -4 1.2|hroby 5 9 -10 1.2|jizo 2.7 8|torii -9 11 20 1.1|suchy_strom 8.5 11 0 1.4|borovice -2.6 14 0 1.8|borovice 5 14.5 0 1.7|lucerna -2.6 8'),
  pole: list('snopy -6 9 0 1.2|snopy -1.5 11.5 0 1.2|snopy 4 9.5 0 1.2|snopy 8 12.5 0 1.2|strasak 1.6 9.2 10 1.2|dum -10 14.5 20|dum 11 17 -20|plot -8.6 7.5 15|plot 7.5 7.8 -12|javor -4 15 0 1.4'),
  skaly: list('skala -8 9 20 1.6|skala 8 9.5 -30 1.7|skala -3.5 13 60 1.8|skala 4 13.5 10 2|skala -13 13 0 2.2|skala 13 14 0 2.2|borovice -5.6 10.5 0 1.3|suchy_strom 5.4 10 0 1.3|kameny 0.6 10'),
  sin: list('sin 0 3.2|paravan -4.7 6.2 8 1.2|paravan 4.7 6.2 -8 1.2|oltar 0 7.4 0 1.2'),
};
// kde vedlejší postava je a v jakém je stavu: hra podle toho drží její místo i polohu
export const PLACES = { u_nas: 'mezi námi (přítel, posel, vesničan, zajatec)', proti: 'naproti nám s odstupem (vyjednavač, nepřátelský oddíl)', na_hradbe: 'nahoře na hradbě, mluví na nás shora', u_brany: 'hlídá vzadu před bránou', stranou: 'stranou na kraji' };
export const STATES = { volny: 'stojí a může chodit', svazany: 'zajatec, svázaný klečí na zemi', raneny: 'raněný sedí na zemi', kleci: 'klečí', sedi: 'sedí' };
export const WEATHER = { nic: 'nic', kvety: 'okvětní lístky', listi: 'padající listí', snih: 'sníh', dest: 'déšť', popel: 'popel a jiskry', svetlusky: 'světlušky' };
export const GESTURES = { mluvi: 'mluví a rozkládá rukou', ukloni: 'ukloní se', ukaz: 'ukáže směrem k "at"', mavni: 'mávne', tas: 'tasí a zvedne zbraň', poklekni: 'poklekne a zůstane', sedni: 'sedne si a zůstane', vstan: 'vstane', pokyv: 'přikývne', zavrt: 'zavrtí hlavou', zaloz: 'založí ruce', oslav: 'zvedne obě ruce', smutek: 'svěsí hlavu', lekni: 'lekne se a couvne', padni: 'padne k zemi' };
export const SHOTS = { celek: 'všichni', detail: 'tvář jednoho', dvojice: 'dva proti sobě', pres_rameno: 'přes rameno "with" na "on"', podhled: 'zespodu, hrozivě', nadhled: 'shora, osaměle', jizda: 'kamera pomalu jede kolem všech', pohled: 'na místo "at" v pozadí' };
