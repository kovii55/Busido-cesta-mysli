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
export const PROPS = { ohniste: 'ohniště', stan: 'stan', prapory: 'prapory', lucerna: 'kamenná lucerna', stul: 'stolek s mapou', vuz: 'vůz', sudy: 'sudy', trosky: 'ohořelé trámy', kameny: 'balvany' };
