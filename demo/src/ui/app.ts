// 战斗 Demo UI（§10.0 实施顺序第 2—4 步）：
// 编队 / 站位 / 加点 → 战前顺序预览 → 开战（演出必播、不可跳过、×1 / ×4）→ 结算 / 失败战报 → 调试面板。
// 演出播放器只消费引擎事件流，不参与结算（§4.1 / §12.1 第 5 条）；播完跑一次一致性断言。

import { DIRECTIONS_BY_ROLE, NODES } from '../config/nodes.ts';
import type { NodeKey } from '../config/nodes.ts';
import { NUM } from '../config/numbers.ts';
import { ENEMIES, validateStage } from '../config/enemies.ts';
import { PETS, PET_ORDER } from '../config/pets.ts';
import type { DirectionId, PetId } from '../config/pets.ts';
import { STAGES, aoeCount, buildEnemies, stageTags } from '../config/stages.ts';
import type { StageDef } from '../config/stages.ts';
import { DEFAULT_TEAM, buildTeam } from '../config/team.ts';
import type { TeamSlot } from '../config/team.ts';
import { runBattle } from '../engine/battle.ts';
import { applyEvent, assertPlayback, createPlayback } from '../engine/replay.ts';
import type { Playback } from '../engine/replay.ts';
import type { BattleEvent, BattleResult, EnemyTag, Role, StatusId, Unit, UnitSnap } from '../engine/types.ts';
import { beatMs, planBeats, roundCosts } from './plan.ts';
import type { Beat } from './plan.ts';

interface SlotState {
  pet: PetId;
  direction: DirectionId;
  nodes: number;
  star: number;
  level: number;
}

interface Preset {
  id: string;
  label: string;
  slots: TeamSlot[];
}

interface Prepared {
  stage: StageDef;
  allies: Unit[];
  enemies: Unit[];
  result: BattleResult;
}

/** 槽位序号 = 承伤优先级（§4.3）：前排 2 + 后排 3 */
const POSITIONS = [
  { row: 'front', slot: 1 },
  { row: 'front', slot: 2 },
  { row: 'back', slot: 3 },
  { row: 'back', slot: 4 },
  { row: 'back', slot: 5 },
] as const;

const PRESETS: Preset[] = [
  { id: 'default', label: '默认编队', slots: DEFAULT_TEAM },
  {
    id: 'weak',
    label: '裸队',
    slots: DEFAULT_TEAM.map((s) => ({ ...s, star: 0, level: 0, nodes: 0 })),
  },
];

const STARS = [0, 5, 10, 15, 20];

const ROLE: Record<Role, string> = { dps: '输出', tank: '肉盾', healer: '奶妈', support: '辅助' };
const TAG: Record<EnemyTag, string> = {
  burst: '爆发',
  multi: '多段',
  heal: '治疗',
  control: '控制',
  shield: '护盾',
  enrage: '狂暴',
};
const STATUS: Record<StatusId, string> = {
  silence: '沉默',
  burn: '灼烧',
  atk_down: '降攻',
  hp_down: '降生命',
  taunt: '嘲讽',
  guard: '援护',
  shield: '护盾',
};
const DIRECTION: Record<DirectionId, string> = {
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

/** 数值表热改：只列运行时读取的字段（敌方模板的技能时长在模块加载时取快照，改这里不生效） */
const NUM_FIELDS: [string, string][] = [
  ['MAX_ROUNDS', '回合上限'],
  ['CD_BASE', '技能基准 CD'],
  ['CD_MIN', 'CD 硬下限'],
  ['BASIC_POWER', '普攻倍率'],
  ['BURN_CAP', '灼烧层数上限'],
  ['CLEANSE_ALL_NOMINAL', '清除全部的名义数量'],
  ['LEVEL_PCT', '技能等级每级 +%'],
  ['LEVEL_CD_STEP', '每几级减 1 CD'],
  ['DECAY.1', '命中 1 目标'],
  ['DECAY.2', '命中 2 目标'],
  ['DECAY.3', '命中 3 目标'],
  ['DECAY.5', '命中 4+ 目标'],
  ['ENRAGE_THRESHOLD_PCT', '狂暴触发生命 %'],
  ['ENRAGE_BONUS_PCT', '狂暴伤害 +%'],
];

const NUM_DEFAULT = structuredClone(NUM);
const NODES_DEFAULT = structuredClone(NODES);

const esc = (s: string): string =>
  s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

const newSeed = (): number => Math.floor(Math.random() * 2 ** 31);
const posLabel = (i: number): string => `${POSITIONS[i].row === 'front' ? '前排' : '后排'} ${POSITIONS[i].slot}`;
const isFrozen = (d: DirectionId): boolean => NODES[d].every((n) => n.frozen);
/** 节点参数被调试面板改过（标签文字不会跟着变，界面必须标出来） */
const nodeEdited = (d: DirectionId, i: number): boolean =>
  JSON.stringify(NODES[d][i].effects) !== JSON.stringify(NODES_DEFAULT[d][i].effects);

let level = 1;
let team: SlotState[] = loadPreset('default');
let selected = 0;
let seed = newSeed();
let revealed = false;
let playing = false;
let speed: 1 | 4 = 1;
let timer = 0;
let stageError = '';
const overrides = new Map<number, { units: string[]; scale: number }>();

/** 演出播放器状态 */
let pb: Playback | null = null;
let consumed: BattleEvent[] = [];
let measured: { round: number; ms: number; budget: number }[] = [];
let assertion: string[] | null = null;
let banner = '';
let bannerCast = false;
/** 顺序条：整回合出手序列 + 状态（纯表现层，由事件推导，不参与结算） */
let roundOrder: { uid: string; state: 'done' | 'now' | 'todo' }[] = [];

let prepared = prepare();

function loadPreset(id: string): SlotState[] {
  const slots = PRESETS.find((p) => p.id === id)!.slots;
  return POSITIONS.map((pos) => {
    const s = slots.find((x) => x.row === pos.row && x.slot === pos.slot)!;
    return { pet: s.pet, direction: s.direction, nodes: s.nodes, star: s.star, level: s.level };
  });
}

function toSlots(): TeamSlot[] {
  return team.map((s, i) => ({ ...s, row: POSITIONS[i].row, slot: POSITIONS[i].slot }));
}

function stageDef(l: number): StageDef {
  const base = STAGES.find((s) => s.level === l)!;
  const ov = overrides.get(l);
  return ov ? { ...base, units: [...ov.units], scale: ov.scale } : base;
}

/** 引擎瞬时结算：战前就已算完，开战只是把事件流播一遍（§4.1 演出必播、无回放） */
function prepare(): Prepared {
  const stage = stageDef(level);
  const allies = buildTeam(toSlots());
  const enemies = buildEnemies(stage);
  const result = runBattle({ allies, enemies, seed, maxRounds: NUM.MAX_ROUNDS });
  return { stage, allies, enemies, result };
}

function resetPlayback(): void {
  window.clearTimeout(timer);
  playing = false;
  pb = null;
  consumed = [];
  measured = [];
  assertion = null;
  banner = '';
  bannerCast = false;
  roundOrder = [];
}

/** 编队改动后重算（演出中断即视为重新开局） */
function reprepare(): void {
  resetPlayback();
  prepared = prepare();
  revealed = false;
  render();
}

/** 每次开战重新 roll 同速顺序（§4.2 真随机） */
function reroll(): void {
  seed = newSeed();
}

function pickPet(pet: PetId): void {
  if (playing) return;
  const from = team.findIndex((s) => s.pet === pet);
  if (from === selected) return;
  if (from >= 0) {
    const cur = team[selected];
    team[selected] = team[from];
    team[from] = cur;
  } else {
    const cur = team[selected];
    const allowed = DIRECTIONS_BY_ROLE[PETS[pet].role] as readonly string[];
    const keep = allowed.includes(cur.direction);
    team[selected] = {
      ...cur,
      pet,
      direction: keep ? cur.direction : PETS[pet].tendency,
      nodes: keep ? cur.nodes : 0,
    };
  }
  reprepare();
}

function swapSlots(i: number): void {
  if (playing || i === selected) return;
  const cur = team[selected];
  team[selected] = team[i];
  team[i] = cur;
  reprepare();
}

function setDirection(direction: DirectionId): void {
  if (playing) return;
  const s = team[selected];
  if (s.direction === direction) return;
  s.direction = direction;
  s.nodes = 0;
  reprepare();
}

function setNodes(k: number): void {
  if (playing) return;
  const s = team[selected];
  if (isFrozen(s.direction)) return;
  s.nodes = k === s.nodes ? k - 1 : k;
  reprepare();
}

function wash(): void {
  if (playing) return;
  const s = team[selected];
  if (isFrozen(s.direction) || s.nodes === 0) return;
  s.nodes = 0;
  reprepare();
}

function recommend(i: number): void {
  const s = team[i];
  s.direction = PETS[s.pet].tendency;
  s.nodes = 4;
}

// ───────────────────────── 调试面板写入 ─────────────────────────

function setNum(path: string, value: number): void {
  const keys = path.split('.');
  let cur = NUM as unknown as Record<string, unknown>;
  for (const k of keys.slice(0, -1)) cur = cur[k] as Record<string, unknown>;
  cur[keys[keys.length - 1]] = value;
}

function getNum(path: string): number {
  let cur = NUM as unknown as Record<string, unknown>;
  for (const k of path.split('.')) cur = cur[k] as Record<string, unknown>;
  return cur as unknown as number;
}

function setNodeParam(dir: DirectionId, i: number, key: NodeKey, value: number): void {
  const effects = NODES[dir][i].effects as Record<string, number>;
  effects[key] = value;
}

function setEnemyTemplate(slot: number, id: string): void {
  const base = stageDef(level);
  const units = [...base.units];
  units[slot] = id;
  const errors = validateStage(units);
  if (errors.length > 0) {
    stageError = `第 ${level} 层编排违规：${errors.join('；')}`;
    render();
    return;
  }
  stageError = '';
  overrides.set(level, { units, scale: base.scale });
  reprepare();
}

function setStageScale(scale: number): void {
  const base = stageDef(level);
  if (!Number.isFinite(scale) || scale <= 0) return;
  stageError = '';
  overrides.set(level, { units: [...base.units], scale });
  reprepare();
}

// ───────────────────────── 演出播放器 ─────────────────────────

function startPlayback(): void {
  if (playing) return;
  resetPlayback();
  pb = createPlayback(prepared.result.initial);
  playing = true;
  revealed = false;
  render();

  const beats = planBeats(prepared.result.events);
  const costs = new Map(roundCosts(beats).map((c) => [c.round, c.budget]));
  let i = 0;
  let roundNo = -1;
  let roundStart = performance.now();

  const step = (): void => {
    if (!pb) return;
    const now = performance.now();
    if (i >= beats.length) {
      finishPlayback();
      return;
    }
    const beat = beats[i++];
    if (beat.round !== roundNo) {
      roundNo = beat.round;
      roundStart = now;
    }

    for (const ev of beat.events) {
      consumed.push(ev);
      applyEvent(pb, ev);
      show(ev, beat);
    }
    paintBattle();

    const wait = beatMs(beat, speed);
    const next = beats[i];
    const lastOfRound = !next || next.fixed || next.round !== beat.round;
    if (lastOfRound && !beat.fixed) {
      measured.push({
        round: beat.round,
        ms: Math.round(performance.now() - roundStart + wait),
        budget: costs.get(beat.round) ?? 0,
      });
      roundNo = -1;
    }
    timer = window.setTimeout(step, Math.max(0, wait - (performance.now() - now)));
  };

  timer = window.setTimeout(step, 0);
}

function finishPlayback(): void {
  playing = false;
  revealed = true;
  assertion = assertPlayback(prepared.result, consumed);
  render();
  if (prepared.result.win && level < STAGES.length) {
    timer = window.setTimeout(() => {
      level += 1;
      reroll();
      reprepare();
    }, 1200);
  }
}

/** 事件 → 表现层（只画，不算） */
function show(ev: BattleEvent, beat: Beat): void {
  trackOrder(ev);
  switch (ev.type) {
    case 'round':
      banner = `第 ${ev.round} 回合`;
      bannerCast = false;
      break;
    case 'act':
      banner = ev.cast ? `「${ev.label}」` : '';
      bannerCast = ev.cast;
      break;
    case 'pull':
      banner = `拉条：${ev.side === 'ally' ? '我方' : '敌方'}先手 ${ev.rounds} 回合`;
      bannerCast = true;
      break;
    case 'miss':
      pushFloat(ev.source, `${ev.label} 空放`, 'txt', beat);
      break;
    case 'damage': {
      const cls = sideOf(ev.source) === 'ally' ? 'dmg-ally' : 'dmg-enemy';
      pushFloat(ev.target, `-${ev.dealt}`, cls, beat);
      if (ev.absorbed > 0) pushFloat(ev.target, `护盾 -${ev.absorbed}`, 'shd', beat);
      break;
    }
    case 'burn': {
      const cls = sideOf(ev.source) === 'ally' ? 'dmg-ally' : 'dmg-enemy';
      pushFloat(ev.target, `灼烧 -${ev.dealt}`, cls, beat);
      break;
    }
    case 'heal':
      pushFloat(ev.target, `+${ev.amount}`, 'heal', beat);
      break;
    case 'shield':
      pushFloat(ev.target, `护盾 +${ev.amount}`, 'shd', beat);
      break;
    case 'status':
      pushFloat(ev.target, ev.applied ? STATUS[ev.id] : `${STATUS[ev.id]}落空`, 'txt', beat);
      break;
    case 'cleanse':
      pushFloat(ev.target, `净化 ×${ev.cleared}`, 'txt', beat);
      break;
    case 'mark':
      pushFloat(ev.target, `震慑 -${ev.value}%`, 'txt', beat);
      break;
    case 'death':
      pushFloat(ev.uid, '倒下', 'txt', beat);
      break;
    default:
      break;
  }
}

function sideOf(uid: string): 'ally' | 'enemy' {
  return prepared.allies.some((u) => u.uid === uid) ? 'ally' : 'enemy';
}

/** 顺序条状态：整回合序列由 round 事件给出，拉条按 pull 事件重排（§3.3） */
function trackOrder(ev: BattleEvent): void {
  switch (ev.type) {
    case 'round':
      roundOrder = ev.order.map((uid) => ({ uid, state: 'todo' as const }));
      break;
    case 'act': {
      const queue = new Set(ev.queue);
      for (const e of roundOrder) {
        if (e.uid === ev.uid) e.state = 'now';
        else if (queue.has(e.uid)) e.state = 'todo';
        else e.state = 'done';
      }
      break;
    }
    case 'pull': {
      const pos = new Map(ev.order.map((uid, i) => [uid, i]));
      const rest = roundOrder.filter((e) => !pos.has(e.uid));
      const todo = roundOrder
        .filter((e) => pos.has(e.uid))
        .sort((a, b) => pos.get(a.uid)! - pos.get(b.uid)!);
      roundOrder = [...rest, ...todo];
      break;
    }
    case 'skip':
      for (const e of roundOrder) if (e.uid === ev.uid) e.state = 'done';
      break;
    case 'end':
      for (const e of roundOrder) if (e.state === 'now') e.state = 'done';
      break;
    default:
      break;
  }
}

function pushFloat(uid: string, text: string, cls: string, beat: Beat): void {
  const host = document.querySelector<HTMLElement>(`.bu[data-uid="${uid}"] .bu-floats`);
  if (!host) return;
  const el = document.createElement('span');
  el.className = `float ${cls}`;
  el.textContent = text;
  el.style.animationDuration = `${Math.max(260, beatMs(beat, speed))}ms`;
  el.addEventListener('animationend', () => el.remove());
  host.appendChild(el);
}

// ───────────────────────── 渲染 ─────────────────────────

function headerHtml(): string {
  const levels = STAGES.map(
    (s) =>
      `<option value="${s.level}"${s.level === level ? ' selected' : ''}>第 ${s.level} 层 · ${esc(s.name)}</option>`,
  ).join('');
  const presets = PRESETS.map(
    (p) => `<button data-act="preset" data-id="${p.id}"${playing ? ' disabled' : ''}>套用「${esc(p.label)}」</button>`,
  ).join('');
  return `
    <header>
      <h1>宠物爬塔 · 战斗 Demo</h1>
      <div class="controls">
        <label>层数 <select id="level"${playing ? ' disabled' : ''}>${levels}</select></label>
        ${presets}
        <button data-act="team-recommend"${playing ? ' disabled' : ''}>全队推荐加点</button>
      </div>
    </header>`;
}

function stageHtml(p: Prepared): string {
  const tags = stageTags(p.stage)
    .map((t) => `<span class="chip">${TAG[t]}</span>`)
    .join('');
  return `
    <section>
      <div class="stage-head">
        <span class="stage-name">第 ${p.stage.level} 层 · ${esc(p.stage.name)}</span>
        ${tags || '<span class="chip">无标签</span>'}
        <span class="chip">AOE 单位 ×${aoeCount(p.stage)}</span>
        <span class="chip">数值缩放 ×${p.stage.scale}</span>
        ${overrides.has(level) ? '<span class="chip warn">已改敌方编排</span>' : ''}
      </div>
      ${stageError ? `<p class="err">${esc(stageError)}</p>` : ''}
    </section>`;
}

function teamHtml(): string {
  const pool = PET_ORDER.map((id) => {
    const def = PETS[id];
    const at = team.findIndex((s) => s.pet === id);
    return `
      <button class="pet${at >= 0 ? ' in-team' : ''}" data-act="pet" data-pet="${id}"${playing ? ' disabled' : ''}>
        <span class="pet-name">${esc(def.name)}</span>
        <span class="pet-meta">${ROLE[def.role]} · ${def.range === 'melee' ? '近战' : '远程'} · 速度 ${def.speed}</span>
        <span class="pet-meta">倾向「${DIRECTION[def.tendency]}」· 被动「${esc(def.passive.name)}」</span>
        <span class="pet-where">${at >= 0 ? '已上阵 · ' + posLabel(at) : '未上阵'}</span>
      </button>`;
  }).join('');

  const card = (i: number) => {
    const s = team[i];
    const def = PETS[s.pet];
    return `
      <div class="slot${i === selected ? ' selected' : ''}">
        <button class="slot-select" data-act="slot" data-i="${i}"${playing ? ' disabled' : ''}>
          <span class="slot-pos">${posLabel(i)}</span>
          <span class="slot-name">${esc(def.name)}</span>
          <span class="slot-meta">${ROLE[def.role]} · ${DIRECTION[s.direction]} ${s.nodes}/4 · ${s.star}★ · ${s.level} 级</span>
        </button>
        <button class="mini" data-act="swap" data-i="${i}"${i === selected || playing ? ' disabled' : ''}>与选中换位</button>
      </div>`;
  };

  const s = team[selected];
  const def = PETS[s.pet];
  const dirs = (DIRECTIONS_BY_ROLE[def.role] as readonly DirectionId[])
    .map(
      (d) =>
        `<button class="dir${d === s.direction ? ' on' : ''}" data-act="dir" data-dir="${d}"${playing ? ' disabled' : ''}>${DIRECTION[d]}${isFrozen(d) ? '（冻结）' : ''}</button>`,
    )
    .join('');
  const nodes = NODES[s.direction]
    .map(
      (n, i) => `
        <button class="node${i < s.nodes ? ' lit' : ''}" data-act="node" data-k="${i + 1}"${n.frozen || playing ? ' disabled' : ''}>
          <span class="node-no">${i + 1}</span>${esc(n.label)}${nodeEdited(s.direction, i) ? '<span class="chip warn">参数已改</span>' : ''}
        </button>`,
    )
    .join('');

  return `
    <section>
      <h2>编队（8 选 5）· 站位（前排 2 + 后排 3）· 加点</h2>
      <div class="team-layout">
        <div>
          <h3>宠物池<span class="note">　点宠物 = 换进选中槽位；已在队内则互换位置</span></h3>
          <div class="pool">${pool}</div>
        </div>
        <div>
          <h3>站位<span class="note">　槽位序号 = 承伤优先级</span></h3>
          <div class="formation">
            <div class="row-label">前排</div>
            <div class="row">${card(0)}${card(1)}</div>
            <div class="row-label">后排</div>
            <div class="row">${card(2)}${card(3)}${card(4)}</div>
          </div>
        </div>
      </div>
      <div class="build">
        <h3>加点 · ${esc(def.name)}（${ROLE[def.role]} · 主动「${esc(def.skill.name)}」）</h3>
        <div class="dirs">${dirs}</div>
        <div class="nodes">${nodes}</div>
        <div class="build-actions">
          <button data-act="wash"${playing ? ' disabled' : ''}>洗点</button>
          <button data-act="recommend"${playing ? ' disabled' : ''}>推荐加点（${DIRECTION[def.tendency]}）</button>
          ${isFrozen(s.direction) ? '<span class="note">该方向 demo 冻结，节点不生效（§3.1）</span>' : ''}
        </div>
        <p class="note">线性路径 1→2→3→4：点第 N 个节点 = 投入 N 点，再点一次最后一个 = 撤回。洗点免费、不限次数（§3.7）。</p>
      </div>
    </section>`;
}

// ── 战斗舞台 ──

function unitCardHtml(u: Unit): string {
  const meta = `${ROLE[u.role]} · ${u.range === 'melee' ? '近战' : '远程'} · 「${esc(u.skill.name)}」${
    u.tags.length > 0 ? ' · ' + u.tags.map((t) => TAG[t]).join(' / ') : ''
  }`;
  return `
    <div class="bu ${u.side}" data-uid="${u.uid}">
      <div class="bu-top">
        <span class="bu-name">${esc(u.name)}</span>
        <span class="bu-cd"></span>
      </div>
      <div class="bu-meta">${meta}</div>
      <div class="bu-bar"><i class="hp"></i><i class="sh"></i></div>
      <div class="bu-hp"></div>
      <div class="bu-st"></div>
      <div class="bu-floats"></div>
    </div>`;
}

function battleHtml(p: Prepared): string {
  return `
    <section class="battle">
      <div class="battle-head">
        <h2>战斗演出</h2>
        <div class="speed">
          <button data-act="speed" data-speed="1" class="${speed === 1 ? 'on' : ''}">×1</button>
          <button data-act="speed" data-speed="4" class="${speed === 4 ? 'on' : ''}">×4</button>
          <span class="note">演出必播、不可跳过、不做回放（§4.1）；加速只改播放速度，不改事件流</span>
        </div>
      </div>
      <div class="banner" id="banner"></div>
      <div class="orderbar" id="orderbar"></div>
      <div class="field" id="field">
        <div class="side">${p.allies.map(unitCardHtml).join('')}</div>
        <div class="side">${p.enemies.map(unitCardHtml).join('')}</div>
      </div>
      <div class="battle-foot" id="battle-foot"></div>
    </section>`;
}

function snapOf(uid: string): UnitSnap | undefined {
  return pb?.units.get(uid);
}

function paintUnit(u: Unit): void {
  const el = document.querySelector<HTMLElement>(`.bu[data-uid="${u.uid}"]`);
  if (!el) return;
  const s = snapOf(u.uid);
  if (!s) return;

  const pct = Math.max(0, Math.min(100, (s.hp / s.maxHp) * 100));
  const shield = s.statuses.find((x) => x.id === 'shield');
  const shPct = shield ? Math.max(0, Math.min(100, (shield.value / s.maxHp) * 100)) : 0;

  el.classList.toggle('dead', !s.alive);
  el.classList.toggle('acting', pb?.actor === u.uid);
  el.querySelector<HTMLElement>('.hp')!.style.width = `${pct}%`;
  el.querySelector<HTMLElement>('.sh')!.style.width = `${shPct}%`;
  el.querySelector<HTMLElement>('.bu-hp')!.textContent = `${s.hp} / ${s.maxHp}${shield ? `　护盾 ${shield.value}` : ''}`;
  el.querySelector<HTMLElement>('.bu-cd')!.textContent = `CD ${s.cd}`;
  el.querySelector<HTMLElement>('.bu-st')!.innerHTML = s.statuses
    .filter((x) => x.id !== 'shield')
    .map((x) => `<span class="st ${x.id}">${STATUS[x.id]}${x.id === 'burn' ? ` ×${x.stacks}` : ''} ${x.remaining}</span>`)
    .join('');
}

function orderBarHtml(p: Prepared): string {
  const all = [...p.allies, ...p.enemies];
  const byUid = new Map(all.map((u) => [u.uid, u]));

  if (pb) {
    const stateLabel = { done: '已行动', now: '行动中', todo: '待行动' };
    const steps = roundOrder
      .map((e, i) => {
        const u = byUid.get(e.uid)!;
        const snap = snapOf(e.uid);
        return `
          <div class="ob ${u.side} ${e.state}${snap && !snap.alive ? ' gone' : ''}">
            <span class="ob-no">${i + 1}</span>
            <span class="ob-nm">${esc(u.name)}</span>
            <span class="ob-state">${stateLabel[e.state]}</span>
          </div>`;
      })
      .join('');
    return `<span class="ob-round">第 ${pb.round} 回合</span>${steps}`;
  }

  // 战前：第 1 回合顺序预览（含是否释放主动 + 行动后 CD，§4.4）
  const speedCount = new Map<number, number>();
  for (const u of all) speedCount.set(u.speed, (speedCount.get(u.speed) ?? 0) + 1);
  const seen = new Set(p.result.firstRound.map((a) => a.uid));
  const entries = [
    ...p.result.firstRound.map((a) => ({ unit: byUid.get(a.uid)!, cast: a.cast, cd: a.cd, acted: true })),
    ...all.filter((u) => !seen.has(u.uid)).map((u) => ({ unit: u, cast: false, cd: u.cd, acted: false })),
  ];
  const steps = entries
    .map((e, i) => {
      const u = e.unit;
      const act = e.acted
        ? e.cast
          ? `<div class="ob-act cast">「${esc(u.skill.name)}」· CD ${e.cd}</div>`
          : `<div class="ob-act">普攻 · CD ${e.cd}</div>`
        : `<div class="ob-act">首回合未出手</div>`;
      const tie = (speedCount.get(u.speed) ?? 0) > 1 ? ' · 同速随机' : '';
      return `
        <div class="ob ${u.side}${e.acted ? '' : ' skipped'}">
          <span class="ob-no">${i + 1}</span>
          <span class="ob-nm">${esc(u.name)}</span>
          <span class="ob-meta">${ROLE[u.role]} · 速度 ${u.speed}${tie}</span>
          ${act}
        </div>`;
    })
    .join('');
  return `<span class="ob-round">第 1 回合预览</span>${steps}`;
}

function battleFootHtml(p: Prepared): string {
  const r = p.result;
  const lines: string[] = [];
  if (pb) {
    lines.push(`事件流 ${consumed.length} / ${r.events.length} 条`);
    const worst = measured.reduce<{ round: number; ms: number; budget: number } | null>(
      (acc, m) => (!acc || m.ms > acc.ms ? m : acc),
      null,
    );
    if (worst) {
      lines.push(`最长回合演出 ${worst.ms}ms（第 ${worst.round} 回合 · 上限 ${worst.budget}ms）`);
    }
  } else if (!revealed) {
    lines.push(`共 ${r.rounds} 回合 · ${r.events.length} 条事件 · 开战后逐回合演出`);
  }
  if (assertion) {
    lines.push(
      assertion.length === 0
        ? `<b class="ok">演出 = 结算：${consumed.length} 条事件逐条一致</b>`
        : `<b class="err">演出 ≠ 结算：${esc(assertion.slice(0, 3).join('；'))}</b>`,
    );
  }
  return lines.join('　·　');
}

function paintBattle(): void {
  const p = prepared;
  for (const u of [...p.allies, ...p.enemies]) paintUnit(u);

  const b = document.getElementById('banner');
  if (b) {
    b.textContent = banner;
    b.className = `banner${bannerCast ? ' cast' : ''}`;
  }
  const ob = document.getElementById('orderbar');
  if (ob) ob.innerHTML = orderBarHtml(p);
  const foot = document.getElementById('battle-foot');
  if (foot) foot.innerHTML = battleFootHtml(p);
}

// ── 结算 / 战报 ──

function reasonHtml(r: BattleResult): string {
  const lines = r.timeout
    ? [
        `15 回合内没能清场，敌方还剩 ${r.survivors.enemy} 个单位`,
        '方向：输出够不够、敌方治疗有没有拖住节奏、敌方生命是不是太高',
      ]
    : [
        `第 ${r.rounds} 回合我方全灭`,
        '方向：承伤分配（站位）、治疗量、嘲讽 / 援护覆盖、有没有被沉默打断',
      ];
  return `<ul class="reason">${lines.map((l) => `<li>${esc(l)}</li>`).join('')}</ul>`;
}

function reportHtml(r: BattleResult): string {
  const entry = (e: BattleResult['log'][number]) =>
    `<div class="entry${e.key ? ' key' : ''}">${esc(e.actor)}：${esc(e.text)}</div>`;

  const keys = r.log.filter((e) => e.key).map(entry).join('');
  const groups: string[] = [];
  let current = 0;
  for (const e of r.log) {
    if (e.round !== current) {
      current = e.round;
      groups.push(`<div class="round-head">第 ${current} 回合</div>`);
    }
    groups.push(entry(e));
  }

  return `
    <h3>关键回合</h3>
    ${keys || '<p class="note">本次失败没有触发关键回合标记</p>'}
    <h3>全部行动</h3>
    ${groups.join('')}`;
}

function resultHtml(p: Prepared): string {
  if (!revealed) return '';
  const r = p.result;

  if (r.win) {
    const tail =
      level < STAGES.length
        ? `<p class="note">演出播完，自动进入第 ${level + 1} 层…</p>`
        : `<p class="note">20 层已全部通关。</p><p><button data-act="restart">从头再打</button></p>`;
    return `<div class="result win"><div class="result-title">胜</div>${tail}</div>`;
  }

  return `
    <div class="result lose">
      <div class="result-title">败</div>
      ${reasonHtml(r)}
      <p><button data-act="retry" class="primary">再战一次</button></p>
      ${reportHtml(r)}
    </div>`;
}

// ── 调试面板 ──

function debugHtml(p: Prepared): string {
  const s = team[selected];
  const def = PETS[s.pet];
  const tier = s.star >= 20 ? 4 : s.star >= 15 ? 3 : s.star >= 10 ? 2 : s.star >= 5 ? 1 : 0;
  const awName = tier > 0 ? def.awaken[tier - 1].name : '未觉醒';

  const stars = STARS.map(
    (v) => `<option value="${v}"${v === s.star ? ' selected' : ''}>${v}★${v === 0 ? '（未觉醒）' : ''}</option>`,
  ).join('');

  const enemyRows = p.stage.units
    .map((id, i) => {
      const opts = Object.values(ENEMIES)
        .map((t) => `<option value="${t.id}"${t.id === id ? ' selected' : ''}>${esc(t.name)}（${ROLE[t.role]}·${t.range === 'melee' ? '近战' : '远程'}）</option>`)
        .join('');
      return `
        <label>敌方 ${i + 1}
          <select data-bind="enemy" data-slot="${i}"${playing ? ' disabled' : ''}>${opts}</select>
        </label>`;
    })
    .join('');

  const numRows = NUM_FIELDS.map(
    ([path, label]) => `
      <label>${label}
        <input type="number" data-bind="num" data-key="${path}" value="${getNum(path)}"${playing ? ' disabled' : ''} />
      </label>`,
  ).join('');

  const nodeRows = NODES[s.direction]
    .map((n, i) => {
      const effects = Object.entries(n.effects) as [NodeKey, number][];
      if (effects.length === 0) return `<div class="dbg-node"><span class="node-no">${i + 1}</span>${esc(n.label)}</div>`;
      const inputs = effects
        .map(
          ([k, v]) => `
            <label>${k}
              <input type="number" data-bind="node" data-dir="${s.direction}" data-i="${i}" data-key="${k}" value="${v}"${playing ? ' disabled' : ''} />
            </label>`,
        )
        .join('');
      return `<div class="dbg-node"><span class="node-no">${i + 1}</span>${esc(n.label)}${inputs}</div>`;
    })
    .join('');

  return `
    <section class="debug">
      <h2>调试面板<span class="note">　星级 / 等级 / 敌方模板 / 数值表热改（§10.0 第 4 步）</span></h2>
      <h3>当前槽位 · ${esc(def.name)}（${posLabel(selected)}）</h3>
      <div class="dbg-row">
        <label>星级 <select data-bind="star" data-i="${selected}"${playing ? ' disabled' : ''}>${stars}</select></label>
        <label>技能等级 <input type="number" min="0" max="10" data-bind="level" data-i="${selected}" value="${s.level}"${playing ? ' disabled' : ''} /></label>
        <span class="note">觉醒档位 ${tier} · 主动技能「${esc(awName)}」</span>
      </div>
      <h3>敌方编排 · 第 ${p.stage.level} 层</h3>
      <div class="dbg-row">${enemyRows}
        <label>数值缩放 <input type="number" step="0.05" data-bind="scale" value="${p.stage.scale}"${playing ? ' disabled' : ''} /></label>
        <button data-act="stage-reset"${playing || !overrides.has(level) ? ' disabled' : ''}>恢复本层编排</button>
      </div>
      <h3>数值表（占位值，热改即时生效）</h3>
      <div class="dbg-row">${numRows}
        <button data-act="num-reset"${playing ? ' disabled' : ''}>恢复默认</button>
      </div>
      <h3>节点参数 · ${DIRECTION[s.direction]}</h3>
      <div class="dbg-nodes">${nodeRows}
        <button data-act="node-reset"${playing ? ' disabled' : ''}>恢复默认</button>
      </div>
      <p class="note">敌方模板的技能时长在模块加载时取快照，改数值表不生效；节点与数值表改动会立即重算当前战斗。</p>
    </section>`;
}

function render(): void {
  const p = prepared;
  document.getElementById('app')!.innerHTML = [
    headerHtml(),
    stageHtml(p),
    battleHtml(p),
    `<section class="actions">
       <button data-act="fight" class="primary"${playing || revealed ? ' disabled' : ''}>开战</button>
       <span class="note">点开战后逐回合演出，播完才进结算；不提供跳过（§4.1）。</span>
     </section>`,
    resultHtml(p),
    teamHtml(),
    debugHtml(p),
  ].join('');
  paintBattle();
}

function onAct(el: HTMLElement): void {
  switch (el.dataset.act) {
    case 'slot':
      if (playing) return;
      selected = Number(el.dataset.i);
      render();
      break;
    case 'pet':
      pickPet(el.dataset.pet as PetId);
      break;
    case 'swap':
      swapSlots(Number(el.dataset.i));
      break;
    case 'dir':
      setDirection(el.dataset.dir as DirectionId);
      break;
    case 'node':
      setNodes(Number(el.dataset.k));
      break;
    case 'wash':
      wash();
      break;
    case 'recommend':
      if (playing) return;
      recommend(selected);
      reprepare();
      break;
    case 'team-recommend':
      if (playing) return;
      team.forEach((_, i) => recommend(i));
      reprepare();
      break;
    case 'preset':
      if (playing) return;
      team = loadPreset(el.dataset.id!);
      selected = 0;
      reprepare();
      break;
    case 'speed':
      speed = Number(el.dataset.speed) === 4 ? 4 : 1;
      for (const b of document.querySelectorAll<HTMLElement>('[data-act="speed"]')) {
        b.classList.toggle('on', Number(b.dataset.speed) === speed);
      }
      break;
    case 'fight':
      startPlayback();
      break;
    case 'retry':
      reroll();
      reprepare();
      break;
    case 'restart':
      level = 1;
      reroll();
      reprepare();
      break;
    case 'stage-reset':
      overrides.delete(level);
      stageError = '';
      reprepare();
      break;
    case 'num-reset':
      Object.assign(NUM, structuredClone(NUM_DEFAULT));
      reprepare();
      break;
    case 'node-reset': {
      const dir = team[selected].direction;
      NODES[dir] = structuredClone(NODES_DEFAULT[dir]);
      reprepare();
      break;
    }
  }
}

const app = document.getElementById('app')!;
app.addEventListener('click', (e) => {
  const el = (e.target as HTMLElement).closest<HTMLElement>('[data-act]');
  if (el && !el.hasAttribute('disabled')) onAct(el);
});
app.addEventListener('change', (e) => {
  const el = e.target as HTMLInputElement | HTMLSelectElement;
  if (el.id === 'level') {
    if (playing) return;
    level = Number(el.value);
    stageError = '';
    reprepare();
    return;
  }

  const bind = el.dataset.bind;
  if (!bind || playing) return;
  const num = Number(el.value);
  switch (bind) {
    case 'star':
      team[Number(el.dataset.i)].star = num;
      reprepare();
      break;
    case 'level':
      team[Number(el.dataset.i)].level = Math.max(0, Math.min(10, num || 0));
      reprepare();
      break;
    case 'enemy':
      setEnemyTemplate(Number(el.dataset.slot), el.value);
      break;
    case 'scale':
      setStageScale(num);
      break;
    case 'num':
      if (Number.isFinite(num)) {
        setNum(el.dataset.key!, num);
        reprepare();
      }
      break;
    case 'node':
      if (Number.isFinite(num)) {
        setNodeParam(el.dataset.dir as DirectionId, Number(el.dataset.i), el.dataset.key as NodeKey, num);
        reprepare();
      }
      break;
  }
});

render();
