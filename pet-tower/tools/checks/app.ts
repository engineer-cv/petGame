// 应用层断言（状态 / 演出播放器 / 失败战报），跑在 assets 里真正使用的那份代码上。
// 运行：node tools/verify-app.mjs

import * as store from '../../assets/state/store';
import { PlaybackController } from '../../assets/battle/playback';
import { buildReport } from '../../assets/battle/report';
import { NODES } from '../../assets/core/config/nodes';
import { NUM } from '../../assets/core/config/numbers';
import { STAGES } from '../../assets/core/config/stages';
import type { KV } from '../../assets/state/store';

let failed = 0;
const ok = (cond: boolean, msg: string): void => {
  if (cond) return;
  failed += 1;
  console.log(`  ✘ ${msg}`);
};

// ── 演出播放器：×1 / ×4 全程 tick 模拟（16ms 一帧） ──
console.log('── 演出播放器 ──');
let battles = 0;
let worst = { ms: 0, budget: 0, level: 0, round: 0, speed: 1 };
for (const speed of [1, 4] as const) {
  for (const level of [1, 7, 13, 20]) {
    store.setStageLevel(level);
    const p = store.prepare();
    const ctl = new PlaybackController(p.result, p.allies.map((u) => u.uid), speed);
    ctl.start();
    for (let guard = 0; !ctl.finished && guard < 400000; guard += 1) ctl.tick(16);
    battles += 1;
    ok(ctl.finished, `第 ${level} 层 ×${speed}：没有播完`);
    ok(ctl.assertion !== null && ctl.assertion.length === 0, `第 ${level} 层 ×${speed}：演出 ≠ 结算 ${ctl.assertion?.slice(0, 2).join('；')}`);
    ok(ctl.consumedCount === ctl.totalEvents, `第 ${level} 层 ×${speed}：消费 ${ctl.consumedCount} / ${ctl.totalEvents} 条事件`);
    for (const m of ctl.measured) {
      ok(m.ms <= m.budget, `第 ${level} 层 ×${speed}：第 ${m.round} 回合演出 ${m.ms}ms 超过预算 ${m.budget}ms`);
      if (m.ms > worst.ms) worst = { ms: m.ms, budget: m.budget, level, round: m.round, speed };
    }
    const units = ctl.units();
    for (const f of p.result.final) {
      ok(JSON.stringify(units?.get(f.uid)) === JSON.stringify(f), `第 ${level} 层 ×${speed}：${f.uid} 终态与引擎不一致`);
    }
  }
}
console.log(`  ${battles} 场 · 最长单回合演出 ${worst.ms}ms（预算 ${worst.budget}ms · 第 ${worst.level} 层第 ${worst.round} 回合 · ×${worst.speed}）`);

// ── 状态：编队 / 加点 / 存档 / 调试写入 ──
console.log('── 状态与存档 ──');
store.applyPreset('default');
store.select(0);
const moved = store.state.team[3].pet;
store.pickPet(moved);
ok(store.state.team[0].pet === moved, 'pickPet：队内宠物应互换站位');
store.pickPet('ragdoll');
ok(store.state.team[0].pet === 'ragdoll', 'pickPet：队外宠物应替换当前槽位');
store.applyPreset('default');
store.select(store.state.team.findIndex((s) => !store.isFrozen(s.direction)));
store.setNodes(3);
ok(store.state.team[0].nodes === 3, 'setNodes(3) 应解锁到第 3 个节点');
store.setNodes(3);
ok(store.state.team[0].nodes === 2, '再点同一个节点应退回一级');
store.wash();
ok(store.state.team[0].nodes === 0, '洗点应清空节点');
store.recommend(0);
ok(store.state.team[0].nodes === 4, '推荐加点应点满倾向方向');
store.setStar(0, 15);
store.setSkillLevel(0, 99);
ok(store.state.team[0].level === store.MAX_SKILL_LEVEL, '技能等级应夹到上限');
const units = store.stageDef(store.state.level).units;
ok(store.setEnemyTemplate(0, 'healer') !== '', '远程超过 3 个的编排应被拒绝');
ok(store.stageDef(store.state.level).units[0] === units[0], '被拒绝的编排不应写入');
ok(store.setEnemyTemplate(2, 'dps_multi') === '', '合法编排应写入');
ok(store.stageDef(store.state.level).units[2] === 'dps_multi', '合法编排应生效');
store.setStageScale(1.5);
ok(store.stageDef(store.state.level).scale === 1.5, '数值缩放应写入');
ok(!store.setStageScale(0), '非法缩放应被拒绝');
store.setNum('CD_BASE', 9);
ok(store.getNum('CD_BASE') === 9 && NUM.CD_BASE === 9, '数值表热改应即时生效');
store.resetNum();
ok(NUM.CD_BASE === 3, '数值表应恢复默认');
const dir = store.state.team[0].direction;
const key = Object.keys(NODES[dir][0].effects)[0] as keyof (typeof NODES)[typeof dir][number]['effects'];
const original = NODES[dir][0].effects[key] as number;
store.setNodeParam(dir, 0, key, original + 7);
ok(store.nodeEdited(dir, 0), '改过参数的节点应被标记为已编辑');
store.resetNodes();
ok(!store.nodeEdited(dir, 0), '节点参数应恢复默认');

const mem = new Map<string, string>();
const kv: KV = { get: (k) => mem.get(k) ?? null, set: (k, v) => void mem.set(k, v) };
store.applyPreset('weak');
store.setStageLevel(9);
store.markCleared(8);
store.state.speed = 4;
store.save(kv);
store.applyPreset('default');
store.setStageLevel(1);
store.state.cleared = 0;
store.state.speed = 1;
store.load(kv);
const loadedSpeed: number = store.state.speed;
ok(store.state.level === 9 && store.state.cleared === 8 && loadedSpeed === 4, '存档应恢复层数 / 进度 / 速度');
ok(store.state.team.every((s) => s.nodes === 0 && s.star === 0), '存档应恢复编队');
mem.set('pet-tower.save.v1', '{oops');
store.applyPreset('default');
store.load(kv);
ok(store.state.team.length === 5 && store.state.level === 9, '存档损坏时应保留默认编队');

// ── 全部 20 层：两套预设都能开战 ──
console.log('── 关卡 ──');
for (const preset of ['default', 'weak']) {
  store.applyPreset(preset);
  for (const s of STAGES) {
    store.setStageLevel(s.level);
    const p = store.prepare();
    ok(p.result.events.length > 0 && p.result.final.length === 10, `第 ${s.level} 层（${preset}）应产出完整事件流`);
  }
}
console.log(`  ${STAGES.length} 层 × 2 套预设`);

// ── 失败战报 ──
console.log('── 失败战报 ──');
store.applyPreset('weak');
let lose: ReturnType<typeof store.prepare> | null = null;
for (const s of STAGES) {
  store.setStageLevel(s.level);
  const p = store.prepare();
  if (!p.result.win) {
    lose = p;
    break;
  }
}
ok(lose !== null, '裸队应至少在一层失败（战报才有数据可验）');
if (lose) {
  const rep = buildReport(lose.result, [...lose.allies, ...lose.enemies]);
  ok(rep.rows.length > 0, '战报应有行动行');
  ok(rep.reasons.length >= 2, '战报应给出方向性原因');
  ok(rep.rows.every((r) => r.actor !== '' && !r.text.includes('undefined') && !r.text.includes('NaN')), '战报行不应出现空 / 未定义文本');
  ok(rep.keys.every((k) => k.round >= 1 && k.round <= rep.rounds), '关键回合标记应落在战斗回合内');
  const keyRows = rep.rows.filter((r) => r.key).length;
  ok(keyRows >= 1, '关键标记应至少点亮一行');
  ok(
    rep.keys.every((k) => rep.rows.some((r) => r.key && r.round === k.round)),
    '每个关键标记所在回合都应有高亮行',
  );
  console.log(`  第 ${lose.stage.level} 层失败：${rep.rows.length} 行 · 关键标记 ${rep.keys.length} 个 · 原因 ${rep.reasons.length} 条`);
  console.log(`  样例：${rep.rows[0].actor} ${rep.rows[0].text}`);
}

console.log(failed === 0 ? '\n应用层断言：全部通过' : `\n应用层断言失败 ${failed} 条`);
process.exit(failed === 0 ? 0 : 1);
