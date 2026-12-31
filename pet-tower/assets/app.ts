// 应用状态机：屏幕切换 / 点击路由 / 演出推进 / 结算与战报。纯逻辑，不依赖引擎，
// 因此可以在 Node 里用「录制后端」把整条主流程走一遍（tools/checks/screens.ts）。

import { ENEMIES } from './core/config/enemies';
import { NODES } from './core/config/nodes';
import type { NodeKey } from './core/config/nodes';
import { PETS } from './core/config/pets';
import type { DirectionId, PetId } from './core/config/pets';
import type { Unit } from './core/engine/types';
import { PlaybackController } from './battle/playback';
import { buildReport } from './battle/report';
import type { ReportData } from './battle/report';
import * as store from './state/store';
import type { KV, Prepared } from './state/store';
import type { Frame } from './ui/surface';
import type { TabItem } from './ui/kit';
import { C, DIRECTION_NAME, ROLE_NAME, SCREEN } from './ui/theme';
import type { RoleKey } from './ui/theme';
import { drawHome } from './screens/home';
import { drawPrep } from './screens/prep';
import { drawTree } from './screens/tree';
import { drawBattle } from './screens/battle';
import { drawReport, drawWin } from './screens/result';
import { drawDebug, NUM_FIELDS } from './screens/debug';
import { pageSize, REPORT_BUDGET } from './screens/common';

export type ScreenId = 'home' | 'prep' | 'tree' | 'battle' | 'win' | 'report' | 'debug';
export type DebugTab = 'slot' | 'num' | 'node';

const WIN_HOLD_MS = 1200;
const TOAST_MS = 1800;

export class App {
  screen: ScreenId = 'home';
  debugTab: DebugTab = 'slot';
  prepared: Prepared;
  ctl: PlaybackController | null = null;
  report: ReportData | null = null;
  reportStart = 0;
  winLeft = 0;
  readonly winTotal = WIN_HOLD_MS;
  toast = '';
  toastLeft = 0;
  dirty = true;
  readonly state = store.state;

  private readonly kv: KV | null;
  private readonly units = new Map<string, Unit>();

  constructor(kv: KV | null = null) {
    this.kv = kv;
    if (kv) store.load(kv);
    this.prepared = store.prepare();
    this.indexUnits();
  }

  get stage(): Prepared['stage'] {
    return this.prepared.stage;
  }

  get cleared(): number {
    return store.state.cleared;
  }

  get animating(): boolean {
    return (this.screen === 'battle' && !!this.ctl?.playing) || this.screen === 'win' || this.toastLeft > 0;
  }

  // ───────── 供屏幕层读取 ─────────

  tabs(): TabItem[] {
    return [
      { id: 'tab:home', icon: '首', label: '首页', on: this.screen === 'home' },
      { id: 'tab:tree', icon: '技', label: '技能', on: this.screen === 'tree' },
      { id: 'tab:star', icon: '星', label: '升星', disabled: true },
      { id: 'tab:me', icon: '我', label: '我的', disabled: true },
    ];
  }

  posLabel(i: number): string {
    return store.posLabel(i);
  }

  directionLabel(d: string): string {
    const name = DIRECTION_NAME[d] ?? d;
    return store.isFrozen(d as DirectionId) ? `${name}（冻结）` : name;
  }

  roleName(role: RoleKey): string {
    return ROLE_NAME[role];
  }

  unitMeta(i: number): string {
    const s = store.state.team[i];
    return `${DIRECTION_NAME[s.direction] ?? s.direction} ${s.nodes}/4 · ${s.star}★`;
  }

  unitByUid(uid: string): Unit | undefined {
    return this.units.get(uid);
  }

  allowedDirections(pet: PetId): readonly string[] {
    return store.allowedDirections(pet);
  }

  isFrozen(d: string): boolean {
    return store.isFrozen(d as DirectionId);
  }

  nodeEdited(d: string, i: number): boolean {
    return store.nodeEdited(d as DirectionId, i);
  }

  getNum(path: string): number {
    return store.getNum(path);
  }

  hasOverride(): boolean {
    return store.state.overrides.has(store.state.level);
  }

  reportPages(): number {
    const rows = this.report?.rows ?? [];
    let start = 0;
    let pages = 1;
    while (start < rows.length) {
      const n = pageSize(rows, start, SCREEN.w - 44, REPORT_BUDGET);
      start += n;
      if (start < rows.length) pages += 1;
    }
    return pages;
  }

  reportPage(): number {
    const rows = this.report?.rows ?? [];
    let start = 0;
    let page = 0;
    while (start < this.reportStart && start < rows.length) {
      start += pageSize(rows, start, SCREEN.w - 44, REPORT_BUDGET);
      page += 1;
    }
    return page;
  }

  // ───────── 帧驱动 ─────────

  tick(dtMs: number): void {
    if (this.screen === 'battle' && this.ctl) {
      this.ctl.tick(dtMs);
      if (this.ctl.finished) this.finishBattle();
    }
    if (this.screen === 'win') {
      this.winLeft -= dtMs;
      if (this.winLeft <= 0 && store.canAdvance()) this.advance();
    }
    if (this.toastLeft > 0) this.toastLeft = Math.max(0, this.toastLeft - dtMs);
  }

  draw(f: Frame): void {
    f.begin();
    switch (this.screen) {
      case 'home':
        drawHome(f, this);
        break;
      case 'prep':
        drawPrep(f, this);
        break;
      case 'tree':
        drawTree(f, this);
        break;
      case 'battle':
        drawBattle(f, this);
        break;
      case 'win':
        drawWin(f, this);
        break;
      case 'report':
        drawReport(f, this);
        break;
      case 'debug':
        drawDebug(f, this);
        break;
    }
    if (this.toastLeft > 0 && this.toast !== '') {
      const tw = Math.min(SCREEN.w - 32, this.toast.length * 12 + 28);
      f.rect(SCREEN.w / 2 - tw / 2, SCREEN.h - 120, tw, 34, { fill: C.ink, alpha: 0.92, r: 17 });
      f.text(this.toast, SCREEN.w / 2, SCREEN.h - 103, {
        size: 12,
        color: C.white,
        bold: true,
        align: 'center',
        baseline: 'middle',
      });
    }
    f.end();
    this.dirty = false;
  }

  tap(id: string): void {
    const parts = id.split(':');
    const head = parts[0];
    switch (head) {
      case 'tab':
        if (parts[1] === 'home') this.go('home');
        else if (parts[1] === 'tree') this.go('tree');
        else this.say('demo 不含该页（§10.0 范围）');
        break;
      case 'home':
        if (parts[1] === 'debug') this.go('debug');
        else if (parts[1] === 'fight' || parts[1] === 'prep') this.go('prep');
        else if (parts[1] === 'endless') this.say('无尽挑战不在 demo 范围');
        else if (parts[1] === 'level') this.pickLevel(Number(parts[2]));
        break;
      case 'prep':
        if (parts[1] === 'back') this.go('home');
        else if (parts[1] === 'unit') store.select(Number(parts[2]));
        else if (parts[1] === 'pet') {
          store.pickPet(parts[2] as PetId);
          this.reprepare();
        } else if (parts[1] === 'tree') this.go('tree');
        else if (parts[1] === 'fight') this.startBattle();
        break;
      case 'tree':
        if (parts[1] === 'pet') this.pickTreePet(parts[2] as PetId);
        else if (parts[1] === 'dir') {
          store.setDirection(parts[2] as DirectionId);
          this.reprepare();
        } else if (parts[1] === 'node') {
          const dir = parts[2] as DirectionId;
          if (store.state.team[store.state.selected].direction !== dir) store.setDirection(dir);
          store.setNodes(Number(parts[3]) + 1);
          this.reprepare();
        } else if (parts[1] === 'recommend') {
          store.recommend(store.state.selected);
          this.reprepare();
        } else if (parts[1] === 'wash') {
          store.wash();
          this.reprepare();
        }
        break;
      case 'battle':
        if (parts[1] === 'speed') {
          const speed = parts[2] === '4' ? 4 : 1;
          store.state.speed = speed;
          this.ctl?.setSpeed(speed);
        }
        break;
      case 'win':
        if (parts[1] === 'restart') {
          store.restart();
          this.reprepare();
          this.go('home');
        }
        break;
      case 'report':
        if (parts[1] === 'back') this.go('home');
        else if (parts[1] === 'prep') this.go('prep');
        else if (parts[1] === 'retry') {
          store.reroll();
          this.reprepare();
          this.startBattle();
        } else if (parts[1] === 'prev') this.turnPage(-1);
        else if (parts[1] === 'next') this.turnPage(1);
        else if (parts[1] === 'key') this.jumpToRound(Number(parts[2]));
        break;
      case 'debug':
        this.tapDebug(parts);
        break;
      default:
        break;
    }
    this.dirty = true;
    this.persist();
  }

  say(msg: string): void {
    this.toast = msg;
    this.toastLeft = TOAST_MS;
    this.dirty = true;
  }

  // ───────── 内部 ─────────

  private go(screen: ScreenId): void {
    this.screen = screen;
    this.dirty = true;
  }

  private indexUnits(): void {
    this.units.clear();
    for (const u of [...this.prepared.allies, ...this.prepared.enemies]) this.units.set(u.uid, u);
  }

  private reprepare(): void {
    this.prepared = store.prepare();
    this.indexUnits();
    this.report = null;
    this.dirty = true;
  }

  private persist(): void {
    if (this.kv) store.save(this.kv);
  }

  private pickLevel(level: number): void {
    if (level > store.state.cleared + 1) {
      this.say(`先通关第 ${store.state.cleared + 1} 层`);
      return;
    }
    store.setStageLevel(level);
    this.reprepare();
  }

  private pickTreePet(pet: PetId): void {
    const i = store.state.team.findIndex((s) => s.pet === pet);
    if (i < 0) {
      this.say(`${PETS[pet].name}不在编队中（去备战页调整）`);
      return;
    }
    store.select(i);
  }

  private startBattle(): void {
    this.prepared = store.prepare();
    this.indexUnits();
    this.report = null;
    this.ctl = new PlaybackController(
      this.prepared.result,
      this.prepared.allies.map((u) => u.uid),
      store.state.speed,
    );
    this.ctl.start();
    this.go('battle');
  }

  private finishBattle(): void {
    const ctl = this.ctl;
    if (!ctl) return;
    if (ctl.assertion && ctl.assertion.length > 0) {
      this.say(`演出 ≠ 结算：${ctl.assertion[0]}`);
    }
    if (ctl.win) {
      store.markCleared(this.stage.level);
      this.winLeft = WIN_HOLD_MS;
      this.go('win');
      return;
    }
    this.report = buildReport(this.prepared.result, [...this.prepared.allies, ...this.prepared.enemies]);
    this.reportStart = this.lastPageStart();
    this.go('report');
  }

  private advance(): void {
    store.nextLevel();
    this.reprepare();
    this.go('home');
  }

  private pageStarts(): number[] {
    const rows = this.report?.rows ?? [];
    const starts: number[] = [];
    let start = 0;
    while (start < rows.length) {
      starts.push(start);
      start += pageSize(rows, start, SCREEN.w - 44, REPORT_BUDGET);
    }
    return starts.length > 0 ? starts : [0];
  }

  private lastPageStart(): number {
    const starts = this.pageStarts();
    return starts[starts.length - 1];
  }

  private turnPage(delta: number): void {
    const starts = this.pageStarts();
    const cur = Math.max(0, starts.indexOf(this.reportStart));
    const next = Math.max(0, Math.min(starts.length - 1, cur + delta));
    this.reportStart = starts[next];
  }

  private jumpToRound(round: number): void {
    const rows = this.report?.rows ?? [];
    const idx = rows.findIndex((r) => r.round >= round);
    if (idx < 0) return;
    const starts = this.pageStarts();
    let chosen = starts[0];
    for (const s of starts) {
      if (s <= idx) chosen = s;
    }
    this.reportStart = chosen;
  }

  private tapDebug(parts: string[]): void {
    const kind = parts[1];
    const sign = parts[parts.length - 1] === '-' ? -1 : 1;
    const i = store.state.selected;
    if (kind === 'back') {
      this.go('home');
      return;
    }
    if (kind === 'tab') {
      this.debugTab = parts[2] as DebugTab;
      return;
    }
    if (kind === 'star') {
      const stars = store.STARS;
      const cur = stars.indexOf(store.state.team[i].star as (typeof stars)[number]);
      const next = Math.max(0, Math.min(stars.length - 1, cur + sign));
      store.setStar(i, stars[next]);
    } else if (kind === 'level') {
      store.setSkillLevel(i, store.state.team[i].level + sign);
    } else if (kind === 'enemy') {
      const slot = Number(parts[2]);
      const ids = Object.keys(ENEMIES);
      const cur = ids.indexOf(this.stage.units[slot]);
      const next = (cur + sign + ids.length) % ids.length;
      const err = store.setEnemyTemplate(slot, ids[next]);
      if (err !== '') this.say(err);
    } else if (kind === 'scale') {
      store.setStageScale(Math.max(0.1, Math.round((this.stage.scale + sign * 0.05) * 100) / 100));
    } else if (kind === 'stage-reset') {
      store.state.overrides.delete(store.state.level);
    } else if (kind === 'num') {
      const path = parts[2];
      const step = NUM_FIELDS.find(([p]) => p === path)?.[2] ?? 1;
      store.setNum(path, store.getNum(path) + sign * step);
    } else if (kind === 'num-reset') {
      store.resetNum();
    } else if (kind === 'node') {
      const dir = parts[2] as DirectionId;
      const idx = Number(parts[3]);
      const key = parts[4] as NodeKey;
      const cur = (NODES[dir][idx].effects as Record<string, number>)[key] ?? 0;
      store.setNodeParam(dir, idx, key, cur + sign);
    } else if (kind === 'node-reset') {
      store.resetNodes();
    } else {
      return;
    }
    this.reprepare();
  }
}
