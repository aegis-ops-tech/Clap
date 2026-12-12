/**
 * Reference fingerprints (SPEC § 4): seed 7, 256 px, each preset.
 * If one changes, the module's output changed: increase its `version`,
 * then regenerate this file.
 */
export const TEXTURE_REFERENCES: Record<string, Record<string, string>> = {
  'texture.stone': {
    default: 'd3d2da27a01fdf27afcab9241710c0bb3b02cf7eb04055bb597a3ee4847aa52f',
    cobbles: 'd3d2da27a01fdf27afcab9241710c0bb3b02cf7eb04055bb597a3ee4847aa52f',
    rock: '8121ffd378038af6373626e49b8624e514cde5fdab50acce2e905f000eaf226e',
    marble: 'd2f30d8f1c8a8d565ce13f369b11c7e0998670f116ed20682d645d3c9f7b9b96',
  },
  'texture.wood': {
    default: 'b80a26b787057523a3ef144b4ac892f512afdbde4b99d29f886c1b6906a56698',
    floor: '38864c4302bb7b75c4b7e0dd32438abee69235e2e70c3a2ca3d835dc03287a46',
    oak: '7396c9f7264c7a05e6e3b97222c57fdccbcc66cea9906d9a45b7553240eb5e2c',
    pale: '1ce3ae34cce7246997020da4ed13958b2885a43b4e513ffcbf452b8733679c7c',
  },
  'texture.metal': {
    default: 'f07b2df68e100257cf4e7103489a6e6106094565f4e28766f8d0ae9b1bb40101',
    steel: 'd7363f5ac5dcd992a36b3d6d785b2d59a297cde16b0c25daf612782d71eb67be',
    copper: '86c7199d96bd9b8ab4da030ae2d571fec44db7aa83e8f19ef14556919313e99a',
    old: '47fcd963a04f667df96dbf533b01b78fc97ca9031ea3f5b32c9fec275a5795ee',
  },
  'texture.earth': {
    default: '83a816e7fb614f152a622814d4ab61a416b27a48d9609d113dc9002001b951b6',
    soil: 'e5494aae7b2a4d5e31d2661b6f060193ac925d1f8d45820e1105aa54b0599468',
    mud: '161122d22f5f6d8d2182915128ebfaed81e2e4c8440fe193aee432f0838ac7fa',
    path: 'bea7931688e479ff89bb8e8cced1f9e1036955bbcfeea71fb161c4bb2368d26a',
  },
  'texture.sand': {
    default: 'c4d039481e34c4768e592347b773af0414fe626ae5ca15268bf8d9f836d60ce5',
    dune: 'a69ee0bea08849fc03d0ddeddb7b2c0b78bc6751b887a04c02549610e02b11ec',
    beach: 'e8fdaf76b230945229c0646d9987a976de55aa0b7c922fcfba24846e336d31f3',
    flat: 'f3db72448e7700d6ac1b6397af1eb38b2e0362046616a6d4a4111d530805bee4',
  },
  'texture.water': {
    default: '2c59c2de910fbfa67366eee1ce605014fc98663d5c17376dbe5e10b47a511a3e',
    lake: '63bc8557c71cb871ba029d0b096e39be0ceaaf3a3c9363b5993e23878e50a63c',
    sea: '9afabe9ce16c829bacc5bacb87b3f58fe56c706005bab5fc7736467e1185eb8c',
    river: '279cd381e7f2c9a69b29cf8c1ed313679a4dbde8f7125041ecdc91d701c38687',
  },
  'texture.bark': {
    default: 'f2cfb064ff49f6eebad280e20207b17304587b52065bb368430a63da7a3077a3',
    oak: '98bfac1833e6e64d56dccaf94c9a19c80fed49ea012424af75c7b74ad9139dc4',
    pine: '00f5668f53b73334ca9911e064f458002dd9018f3bdb75e3ea527916ee51cc8a',
    birch: '46594003bab53a7b6429bc44bbb35cd395ed4829195b3ac222ade27a87d11ed2',
  },
  'texture.skin': {
    default: '974b2c1c129203f7016c4d547ed27c91ebb7bbdc005632709b4fd1921ebe4009',
    human: '974b2c1c129203f7016c4d547ed27c91ebb7bbdc005632709b4fd1921ebe4009',
    frog: '4c283a38cbb794a2bb397fbbc02c24c08a4c4060cb934cb83cff1579ff63559f',
    old: 'a950b5e9564af9ac945f185611a08ae72997149d317937fa9cad9d8b541b9c03',
  },
  'texture.scales': {
    default: 'f55ad1416b98e9576020a6953df329f91ffec52e5f6ad02c83389b25a6f41b17',
    lizard: 'f55ad1416b98e9576020a6953df329f91ffec52e5f6ad02c83389b25a6f41b17',
    snake: 'e690894d9ffb754ebfb0845cacfbb736c60f8beaf727996181e980edba8a8992',
    fish: '6a4bbc4ff78bc00ea2cafc5e43b738259b57ee49be835fa5ff0db8453a81356a',
  },
  'texture.fur': {
    default: '1c2116f514667194b735a2901a150ff1136829c8e319be54b346d1d0ab8f25d6',
    leopard: '1c2116f514667194b735a2901a150ff1136829c8e319be54b346d1d0ab8f25d6',
    tiger: '0044f3b62b0cb3496b3cbaaf523aa789d6f4edbd0eac590d2ea67ed9a5bd04b8',
    plain: 'bfaf4f6853df97f87d80c80fd83d2bc676b0e2e64501d67083e5ac98ae990784',
  },
};
