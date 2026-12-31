// 屏幕层冒烟：用录制后端把主流程整条走一遍（首页 → 备战 → 技能树 → 调试 → 开战 → 结算 / 战报）。
// 运行：node tools/verify-app.mjs

import { App } from '../../assets/app';
import { withHits } from '../../assets/ui/surface';
import * as store from '../../assets/state/store';
import { Recorder } from './lib/recorder';

let failed = 0;
const ok = (cond: boolean, msg: string): void => {
  if (cond) return;
  failed += 1;
  console.log(`  ✘ ${msg}`);
};

const rec = new Recorder();
const frame = withHits(rec);
const app = new App();
const draw = (): void => {
  app.draw(frame);
  for (const h of frame.hits) {
    if (![h.x, h.y, h.w, h.h].every(Number.isFinite) || h.w <= 0 || h.h <= 0) {
      rec.problems.push(`热区异常 ${h.id}`);
    }
  }
};
const tap = (id: string): void => {
  app.tap(id);
  draw();
};
const has = (id: string): boolean => frame.hits.some((h) => h.id === id);

let frames = 0;
const battleToEnd = (): void => {
  for (let guard = 0; app.screen === 'battle' && guard < 200000; guard += 1) {
    app.tick(16);
    if (guard % 4 === 0) {
      draw();
      frames += 1;
    }
  }
};

console.log('── 主流程 ──');
draw();
ok(app.screen === 'home', '初始应停在首页');
ok(has('home:fight') && has('home:prep') && has('home:debug') && has('tab:tree'), '首页应有关键热区');

tap('home:prep');
ok(app.screen === 'prep', '挑战 / 调整编队应进入备战');
ok(has('prep:fight') && has('prep:tree') && has('prep:unit:0') && has('prep:pet:border'), '备战应有关键热区');
tap('prep:unit:3');
ok(app.state.selected === 3, '点阵型应选中槽位');
tap('prep:pet:border');
ok(app.state.team[3].pet === 'border', '点宠物池应替换 / 互换');

tap('prep:tree');
ok(app.screen === 'tree', '技能树入口应切页');
const dir = app.state.team[app.state.selected].direction;
ok(has(`tree:node:${dir}:0`) && has('tree:recommend') && has('tree:wash'), '技能树应有节点与操作热区');
ok(!app.isFrozen(dir), '默认编队当前方向不应被冻结');
tap('tree:wash');
ok(app.state.team[app.state.selected].nodes === 0, '洗点应清空');
tap(`tree:node:${dir}:1`);
ok(app.state.team[app.state.selected].nodes === 2, '点第 2 个节点应解锁到 2');
tap(`tree:node:${dir}:1`);
ok(app.state.team[app.state.selected].nodes === 1, '再点同一个节点应退回 1');
tap('tree:recommend');
ok(app.state.team[app.state.selected].nodes === 4, '推荐加点应点满');
tap('tab:star');
ok(app.screen === 'tree' && app.toastLeft > 0, '范围外页签应只提示不跳转');
tap('tab:home');
ok(app.screen === 'home', '页签应回到首页');

tap('home:debug');
ok(app.screen === 'debug', '调试面板入口');
tap('debug:tab:num');
ok(has('debug:num:MAX_ROUNDS:+'), '数值表页应有步进器');
tap('debug:num:MAX_ROUNDS:+');
ok(app.getNum('MAX_ROUNDS') === 16, '数值表热改应生效');
tap('debug:num-reset');
ok(app.getNum('MAX_ROUNDS') === 15, '数值表应恢复默认');
tap('debug:tab:node');
ok(has('debug:node-reset'), '节点参数页应有恢复按钮');
tap('debug:tab:slot');
const before = app.stage.units[0];
tap('debug:enemy:0:+');
ok(app.stage.units[0] !== before || app.toastLeft > 0, '切换敌方模板应写入或给出违规提示');
const starBefore = app.state.team[app.state.selected].star;
tap('debug:star:+');
ok(
  app.state.team[app.state.selected].star !== starBefore &&
    store.STARS.includes(app.state.team[app.state.selected].star as (typeof store.STARS)[number]),
  '星级步进应落到下一档',
);
tap('debug:stage-reset');
tap('debug:back');
ok(app.screen === 'home', '调试面板应返回首页');

tap('home:fight');
tap('prep:fight');
ok(app.screen === 'battle' && !!app.ctl?.playing, '开战应进入演出');
tap('battle:speed:4');
ok(app.state.speed === 4, '演出中应可切 ×4');
battleToEnd();
ok(app.screen === 'win' || app.screen === 'report', `演出播完应进结算（当前 ${app.screen}）`);
if (app.screen === 'win') {
  ok(app.cleared >= app.stage.level, '胜利应记录通关层');
  for (let i = 0; i < 200 && app.screen === 'win'; i += 1) app.tick(16);
  ok((app.screen as string) === 'home', '胜利后应自动进下一层');
} else {
  ok(has('report:retry') && has('report:prep') && has('report:next'), '战报应有关键热区');
  tap('report:next');
  tap('report:prev');
  const key = app.report?.keys[0];
  if (key) tap(`report:key:${key.round}`);
  tap('report:prep');
  ok(app.screen === 'prep', '战报应能回到备战');
}

console.log('── 必败局（裸队打第 20 层） ──');
store.applyPreset('weak');
store.setStageLevel(20);
const lose = new App();
const loseFrame = withHits(new Recorder());
lose.draw(loseFrame);
lose.tap('home:fight');
lose.tap('prep:fight');
for (let guard = 0; lose.screen === 'battle' && guard < 200000; guard += 1) {
  lose.tick(16);
  if (guard % 8 === 0) lose.draw(loseFrame);
}
lose.draw(loseFrame);
ok(lose.screen === 'report', `裸队打第 20 层应失败并出战报（当前 ${lose.screen}）`);
ok((lose.report?.rows.length ?? 0) > 0, '战报应有内容');
ok(loseFrame.hits.some((h) => h.id === 'report:retry'), '战报应有再打一次');
lose.tap('report:retry');
ok(lose.screen === 'battle', '再打一次应重新开战');

console.log(`  主流程绘制 ${frames} 帧演出 · 共 ${rec.count} 个图元`);
ok(rec.problems.length === 0, `图元健全性：${rec.problems.slice(0, 5).join('；')}`);

console.log(failed === 0 ? '\n屏幕层冒烟：全部通过' : `\n屏幕层冒烟失败 ${failed} 条`);
process.exit(failed === 0 ? 0 : 1);
