// 设计系统令牌（UI 设计稿 v0.2「咸鱼风 · 卡通厚描边」）。
// 纯数据，不依赖引擎：色板 / 圆角 / 描边 / 阴影 / 渐变 / 文案映射。

export const SCREEN = { w: 375, h: 812 } as const;

export const C = {
  ink: '#2b1a12',
  ink2: '#6d4b36',
  ink3: '#a8886c',

  paper: '#fff8e6',
  paper2: '#ffeec9',
  desk: '#f0c070',
  card: '#fffdf6',
  line: '#e8b96a',

  green: '#35c24d',
  greenD: '#148a2f',
  greenL: '#dffadb',
  greenM: '#a8ecae',

  orange: '#ff8a1f',
  orangeD: '#d9480a',
  orangeL: '#ffe3c9',

  red: '#ef4037',
  redD: '#a81d1d',
  redL: '#ffdcd6',

  gold: '#ffc531',
  goldD: '#d98a00',
  goldL: '#fff1b8',

  blue: '#3b9bff',
  blueD: '#1558c4',
  blueL: '#d9ecff',

  pink: '#ff6fae',
  pinkD: '#c23478',
  pinkL: '#ffe0ee',

  brown: '#a0682f',
  brownL: '#f6e2c8',

  white: '#ffffff',
  hpTrack: '#3a2418',
  barTrack: '#f3dfb0',
} as const;

/** 圆角 / 描边 / 硬阴影（px，设计稿 375 宽基准） */
export const R = { xl: 22, lg: 18, md: 14, sm: 10, pill: 999 } as const;
export const BW = { base: 3, small: 2 } as const;
export const SH = { sticker: 5, small: 3, card: 4, pressed: 2 } as const;

/** 渐变（从上到下的色标） */
export const G = {
  btn: ['#ffffff', '#ffeab8'],
  btnPrimary: ['#7dea86', '#35c24d', '#1f9e38'],
  btnCta: ['#ffd95e', '#ff8a1f', '#f0590a'],
  hero: ['#ffb02e', '#ff7a1a', '#e8500a'],
  burstBanner: ['#ffcf4a', '#ff7a1a', '#e8500a'],
  faceAlly: ['#7dea86', '#35c24d', '#1f9e38'],
  faceEnemy: ['#ff9a90', '#ef4037', '#c9281f'],
  tokenAlly: ['#7dea86', '#35c24d', '#1f9e38'],
  tokenEnemy: ['#ff9a90', '#ef4037', '#c9281f'],
  hpAlly: ['#8ff59a', '#35c24d', '#1f9e38'],
  hpEnemy: ['#ff9a90', '#ef4037', '#c9281f'],
  bar: ['#7dea86', '#35c24d', '#1f9e38'],
  barOrange: ['#ffd95e', '#ff8a1f', '#f0590a'],
  unitAlly: ['#f4ffec', '#d3f7cb'],
  unitEnemy: ['#fff2ee', '#ffd5cd'],
  nodeLit: ['#f4ffec', '#d3f7cb'],
  nodeUlt: ['#fff6c9', '#ffe07a'],
  ladderNow: ['#fff6c9', '#ffe07a'],
  ladderWall: ['#ffe9a8', '#ffcf5a'],
  pickOn: ['#ffd95e', '#ff8a1f', '#f0590a'],
  sky: ['#bfe6ff', '#e4f5ff', '#fff4d6', '#ffe0a0'],
  stage: ['#9fdcff', '#d8f1ff', '#fff4d2', '#f4c869', '#e59f3c'],
} as const;

export const FONT = {
  cn: 'Noto Sans SC',
  num: 'Bahnschrift',
} as const;

/** 伤害数字四色：我方打出白 / 敌方打出红 / 治疗绿 / 护盾蓝 */
export const FLOAT = {
  dmgAlly: '#ffffff',
  dmgEnemy: '#ff6a5f',
  heal: '#6ff088',
  shield: '#8ecbff',
  gap: '#ffd83d',
  text: '#6d4b36',
} as const;

export type RoleKey = 'dps' | 'tank' | 'healer' | 'support';

export const ROLE_NAME: Record<RoleKey, string> = {
  dps: '输出',
  tank: '肉盾',
  healer: '奶妈',
  support: '辅助',
};

export const ROLE_COLOR: Record<RoleKey, string> = {
  dps: C.orange,
  tank: C.brown,
  healer: C.pink,
  support: C.blue,
};

export const TAG_NAME: Record<string, string> = {
  burst: '爆发',
  multi: '多段',
  heal: '治疗',
  control: '控制',
  shield: '护盾',
  enrage: '狂暴',
};

export const STATUS_NAME: Record<string, string> = {
  silence: '沉默',
  burn: '灼烧',
  atk_down: '降攻',
  hp_down: '降生命',
  taunt: '嘲讽',
  guard: '援护',
  shield: '护盾',
};

export const DIRECTION_NAME: Record<string, string> = {
  burst: '爆发',
  burn: '灼烧',
  basic: '普攻特化',
  shield_counter: '护盾反击',
  taunt_tank: '嘲讽承伤',
  guard: '守护援护',
  direct_heal: '直接治疗',
  buff: '增益强化',
  cleanse: '净化',
  control: '控制干扰',
  weaken: '削弱敌方',
  tempo: '节奏调控',
};
