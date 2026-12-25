import {
  ANIM, CEIL, DRAW_TIME, FIRE_COOLDOWN, HX, HZ, K, MAG, STEP,
  angleDiff, blocked, cameraPos, lookDir, newBody, raySphere, rayWorld, stepBody,
} from "../shared/sim.js";

export const MAX_PLAYERS = 12;
export const ROUND_TIME = 240;
const COUNTDOWN = 5;
const END_TIME = 9;
const HISTORY = 0.5; // 延迟补偿最多回溯的秒数
const DROP_EVERY = 35;
const PANIC_MIN = 11;

const rand = (a, b) => a + Math.random() * (b - a);
const pick = (a) => a[Math.floor(Math.random() * a.length)];
const r2 = (v) => Math.round(v * 100) / 100;
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
const yawTo = (a, b) => Math.atan2(-(b.x - a.x), -(b.z - a.z));

function freeSpot() {
  for (;;) {
    const x = rand(-HX + 2.5, HX - 2.5), z = rand(-HZ + 2.5, HZ - 2.5);
    if (!blocked(x, 0, z)) return { x, z };
  }
}

function hitSpheres(e) {
  if (e.anim === ANIM.ROLL) return [{ x: e.x, y: e.y + 0.35, z: e.z, r: 0.42 }];
  const body = { x: e.x, y: e.y + 0.6, z: e.z, r: 0.5 };
  if (e.anim === ANIM.PECK || e.anim === ANIM.FLY) return [body];
  return [body, { x: e.x - Math.sin(e.yaw) * 0.3, y: e.y + 1.15, z: e.z - Math.cos(e.yaw) * 0.3, r: 0.24, head: true }];
}

export class Game {
  constructor() {
    this.players = new Map();
    this.nextPid = 1;
    this.settings = { fill: 8, civilians: 40 };
    this.phase = "lobby";
    this.time = 0;
    this.phaseEnd = 0;
    this.ents = new Map();
    this.drops = [];
    this.events = [];
    this.history = [];
    this.round = 0;
    this.result = null;
  }

  // ---------- 玩家与大厅 ----------
  addPlayer(name) {
    if (this.players.size >= MAX_PLAYERS) return null;
    const base = String(name ?? "").replace(/\s+/g, " ").trim().slice(0, 12) || "无名鸽";
    const taken = new Set([...this.players.values()].map((p) => p.name));
    let unique = base;
    for (let i = 2; taken.has(unique); i++) unique = `${base}#${i}`;
    const p = { pid: this.nextPid++, name: unique, ent: null, queue: [], budget: 0, idle: 0, seq: 0, wins: 0, kills: 0 };
    this.players.set(p.pid, p);
    return p;
  }

  removePlayer(p) {
    this.players.delete(p.pid);
    if (p.ent && !p.ent.dead) {
      this.kill(p.ent, null, "离开了天台");
      this.checkEnd();
    }
    if (!this.players.size) this.toLobby();
  }

  get host() { return this.players.keys().next().value; }

  configure(p, s) {
    if (p.pid !== this.host || this.phase !== "lobby") return;
    const int = (v, lo, hi, old) => (Number.isFinite(v) ? Math.max(lo, Math.min(hi, Math.round(v))) : old);
    this.settings = {
      fill: int(s.fill, 2, MAX_PLAYERS, this.settings.fill),
      civilians: int(s.civilians, 10, 60, this.settings.civilians),
    };
  }

  toLobby() {
    this.phase = "lobby";
    this.ents.clear();
    this.drops = [];
    this.history = [];
    for (const p of this.players.values()) p.ent = null;
  }

  start() {
    if (!this.players.size) return;
    this.toLobby();
    this.round++;
    this.result = null;
    const agents = Math.max(this.players.size, this.settings.fill);
    // 编号打乱，客户端无法从编号推断谁是玩家
    const ids = Array.from({ length: agents + this.settings.civilians }, (_, i) => i + 1);
    for (let i = ids.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [ids[i], ids[j]] = [ids[j], ids[i]];
    }
    const humans = [...this.players.values()];
    ids.forEach((id, i) => {
      const isAgent = i < agents;
      let s = freeSpot();
      if (isAgent) { // 特工之间拉开出生距离
        for (let n = 0; n < 40; n++) {
          if ([...this.ents.values()].every((o) => Math.hypot(o.x - s.x, o.z - s.z) > 9)) break;
          s = freeSpot();
        }
      }
      const e = Object.assign(newBody(s.x, 0, s.z, rand(-Math.PI, Math.PI)), {
        id, agent: isAgent, player: humans[i] ?? null, dead: false, hp: 100, ammo: MAG, kills: 0,
        name: isAgent ? humans[i]?.name ?? `AI 特工 ${i - humans.length + 1}` : "平民鸽",
        gun: false, binoc: false, drawT: 0, fireCd: 0, pitch: 0,
        k: 0, look: 0, plan: 0, panic: 0, panicWait: 0, sus: new Map(), target: null,
      });
      e.look = e.yaw;
      this.ents.set(id, e);
      if (humans[i]) Object.assign(humans[i], { ent: e, queue: [], budget: 0, idle: 0 });
    });
    this.phase = "countdown";
    this.phaseEnd = this.time + COUNTDOWN;
    this.nextDrop = this.time + COUNTDOWN + DROP_EVERY;
  }

  aliveAgents() { return [...this.ents.values()].filter((e) => e.agent && !e.dead); }

  checkEnd() {
    if (this.phase !== "playing" && this.phase !== "countdown") return;
    const alive = this.aliveAgents();
    const timeout = this.phase === "playing" && this.time >= this.phaseEnd;
    if (alive.length > 1 && alive.some((e) => e.player) && !timeout) return;
    let winner = null, reason;
    if (alive.length === 1) { winner = alive[0]; reason = "最后的伪鸽"; }
    else if (!alive.length) reason = "同归于尽";
    else {
      const top = Math.max(...alive.map((e) => e.kills));
      const best = alive.filter((e) => e.kills === top);
      if (best.length === 1 && top > 0) winner = best[0];
      reason = timeout ? "时间到，存活者中击杀最多" : "玩家全灭，AI 获胜";
      if (!winner) reason = timeout ? "时间到，平局" : "玩家全灭，AI 获胜";
    }
    if (winner?.player) winner.player.wins++;
    this.result = {
      winner: winner?.name ?? null, winnerId: winner?.id ?? null, reason,
      table: [...this.ents.values()].filter((e) => e.agent)
        .map((e) => ({ name: e.name, kills: e.kills, alive: !e.dead, ai: !e.player }))
        .sort((a, b) => b.alive - a.alive || b.kills - a.kills),
    };
    this.phase = "ended";
    this.phaseEnd = this.time + END_TIME;
  }

  // ---------- 主循环 ----------
  input(p, m) {
    if (![m.q, m.k, m.y, m.p, m.r].every(Number.isFinite)) return;
    if (p.queue.length < 40) p.queue.push(m);
  }

  tick(dt) {
    this.time += dt;
    if (this.phase === "lobby") return;
    if (this.phase === "countdown" && this.time >= this.phaseEnd) {
      this.phase = "playing";
      this.phaseEnd = this.time + ROUND_TIME;
    }
    if (this.phase === "ended" && this.time >= this.phaseEnd) return this.toLobby();

    for (const p of this.players.values()) this.stepPlayer(p, dt);
    for (const e of this.ents.values()) {
      e.fireCd = Math.max(0, e.fireCd - dt);
      if (e.dead) {
        stepBody(e, 0, e.look, dt);
        e.anim = ANIM.DEAD;
      } else if (!e.player) {
        const busy = e.agent && this.phase === "playing" && this.agentBrain(e, dt);
        if (!busy) this.flockBrain(e, dt);
        this.applyProps(e, e.k, dt);
        const x = e.x, z = e.z;
        stepBody(e, e.k, e.look, dt, !e.agent || e.panic > 0);
        // 撞墙就换主意
        if (e.k & K.FWD && e.ground && Math.hypot(e.x - x, e.z - z) < 0.3 * dt) e.plan = 0;
      }
    }

    if (this.phase === "playing") {
      if (this.time >= this.nextDrop) {
        this.nextDrop = this.time + DROP_EVERY;
        const s = freeSpot();
        this.drops.push({ x: s.x, y: 0, z: s.z });
      }
      for (const e of this.ents.values()) {
        if (!e.agent || e.dead || e.ammo >= MAG) continue;
        const i = this.drops.findIndex((d) => dist(d, e) < 1.1);
        if (i < 0) continue;
        this.drops.splice(i, 1);
        e.ammo = MAG;
        if (e.player) this.events.push({ t: "pickup", to: e.player.pid });
      }
    }

    this.history.push({
      time: this.time,
      ents: [...this.ents.values()].filter((e) => !e.dead)
        .map((e) => ({ id: e.id, x: e.x, y: e.y, z: e.z, yaw: e.yaw, anim: e.anim })),
    });
    while (this.history.length && this.history[0].time < this.time - HISTORY) this.history.shift();
    this.checkEnd();
  }

  stepPlayer(p, dt) {
    const e = p.ent;
    if (!e || e.dead) { p.queue.length = 0; return; }
    // 预算限制每秒能处理的输入步数，防止加速作弊，同时容忍网络抖动
    p.budget = Math.min(p.budget + dt, 0.4);
    p.idle += dt;
    while (p.queue.length && p.budget >= STEP) {
      const m = p.queue.shift();
      p.budget -= STEP;
      p.idle = 0;
      p.seq = m.q;
      e.k = m.k;
      e.look = m.y;
      e.pitch = Math.max(-1.4, Math.min(1.4, m.p));
      this.applyProps(e, m.k, STEP);
      stepBody(e, m.k, m.y, STEP);
      if (m.k & K.SHOOT) this.shoot(e, m.r);
    }
    if (p.idle > 0.25) { // 断流（切后台）时仍受重力
      e.k &= K.GUN;
      e.binoc = false;
      stepBody(e, e.k, e.look, dt);
    }
  }

  applyProps(e, k, dt) {
    e.gun = !!(k & K.GUN);
    e.binoc = !e.gun && !!(k & K.BINOC);
    e.drawT = e.gun ? e.drawT + dt : 0;
  }

  // ---------- 射击 ----------
  shoot(e, viewTime, spread = 0) {
    if (this.phase !== "playing" || e.dead || !e.gun || e.anim === ANIM.ROLL) return;
    if (e.drawT < DRAW_TIME - 0.02 || e.fireCd > 0 || e.ammo <= 0) return;
    e.ammo--;
    e.fireCd = FIRE_COOLDOWN;

    let past = null;
    if (e.player) for (const h of this.history) if (h.time <= viewTime) past = h;
    const targets = (past?.ents ?? this.history[0]?.ents ?? [...this.ents.values()]);
    const list = e.player ? targets : [...this.ents.values()];

    const yaw = e.look + rand(-spread, spread), pitch = e.pitch + rand(-spread, spread);
    const cam = cameraPos(e, yaw, pitch), dir = lookDir(yaw, pitch);
    const trace = (o, d, max, skip) => {
      let t = rayWorld(o, d, max), hit = null, head = false;
      for (const h of list) {
        const live = this.ents.get(h.id);
        if (h.id === e.id || !live || live.dead) continue;
        for (const s of hitSpheres(h)) {
          const th = raySphere(o, d, s, s.r);
          if (th > skip && th < t) { t = th; hit = live; head = !!s.head; }
        }
      }
      return { t, hit, head };
    };
    // 先从镜头找准星落点，再从枪口打过去，枪口被挡就打在掩体上
    const aim = trace(cam, dir, 120, cam.dist);
    const end = { x: cam.x + dir.x * aim.t, y: cam.y + dir.y * aim.t, z: cam.z + dir.z * aim.t };
    const muzzle = { x: e.x, y: e.y + 1.05, z: e.z };
    const len = Math.max(0.01, dist(end, muzzle));
    const d2 = { x: (end.x - muzzle.x) / len, y: (end.y - muzzle.y) / len, z: (end.z - muzzle.z) / len };
    const shot = trace(muzzle, d2, len + 0.3, 0);
    const to = { x: muzzle.x + d2.x * shot.t, y: muzzle.y + d2.y * shot.t, z: muzzle.z + d2.z * shot.t };

    this.events.push({
      t: "shot", id: e.id, a: [muzzle.x, muzzle.y, muzzle.z].map(r2), b: [to.x, to.y, to.z].map(r2), hit: shot.hit?.id ?? 0,
    });
    this.scare(e);
    if (shot.hit) {
      const v = shot.hit;
      v.hp -= shot.head || !v.agent ? 100 : 55;
      if (e.player) this.events.push({ t: "hit", to: e.player.pid, head: shot.head, dead: v.hp <= 0 });
      if (v.player) this.events.push({ t: "hurt", to: v.player.pid, x: r2(e.x), z: r2(e.z) });
      if (v.hp <= 0) this.kill(v, e);
      else v.sus?.set(e.id, 5);
    }
  }

  kill(v, by, note) {
    v.dead = true;
    v.hp = 0;
    v.gun = v.binoc = false;
    v.anim = ANIM.DEAD;
    if (by && v.agent) {
      by.kills++;
      if (by.player) by.player.kills++;
    }
    if (v.agent && v.ammo > 0 && by) this.drops.push({ x: v.x + 0.6, y: v.y, z: v.z });
    this.events.push({ t: "kill", id: v.id, by: by?.name ?? null, name: v.name, civ: !v.agent, note });
  }

  /** 枪响：平民鸽全部惊飞，还留在地上的大多是特工。 */
  scare(src) {
    for (const e of this.ents.values()) {
      if (e.dead) continue;
      if (!e.agent) {
        if (e.panic <= 0) e.panicWait = 0.1 + dist(e, src) * 0.012 + Math.random() * 0.35;
        e.panic = Math.max(e.panic, PANIC_MIN + rand(0, 8));
      } else if (!e.player && e.panic <= 0 && !e.target && Math.random() < 0.5) {
        e.panicWait = rand(0.3, 0.9); // 一半 AI 特工会跟着装惊飞
        e.panic = PANIC_MIN + rand(-3, 4);
      }
    }
  }

  // ---------- 行为 ----------
  flockBrain(e, dt) {
    if (e.panic > 0) {
      e.panicWait -= dt;
      if (e.panicWait > 0) return;
      e.panic -= dt;
      e.orbit ??= { r: rand(9, 20), h: rand(9.5, CEIL - 3), dir: Math.random() < 0.5 ? 1 : -1 };
      const a = Math.atan2(e.z, e.x), out = Math.hypot(e.x, e.z) - e.orbit.r;
      const heading = a + e.orbit.dir * (Math.PI / 2 + Math.max(-0.9, Math.min(0.9, out * 0.12)));
      e.look = Math.atan2(-Math.cos(heading), -Math.sin(heading));
      e.k = K.FWD | (e.y < e.orbit.h ? K.UP : 0);
      if (e.panic <= 0) { e.orbit = null; e.plan = 0; }
      return;
    }
    if (!e.ground) { // 滑翔落地
      e.k = K.FWD;
      return;
    }
    e.plan -= dt;
    if (e.hop > 0) { e.hop -= dt; e.k = K.FWD | K.UP; return; }
    if (e.k & K.FWD && e.wander) e.look += e.wander * dt;
    if (e.plan > 0) return;
    const r = Math.random();
    if (r < 0.42) {
      // 尽量往空地走，靠近边缘就转回来
      const edge = Math.abs(e.x) > HX - 5 || Math.abs(e.z) > HZ - 5 || e.y > 0.1;
      e.look = edge ? yawTo(e, { x: rand(-15, 15), z: rand(-10, 10) }) : e.look + rand(-1.8, 1.8);
      e.wander = rand(-0.5, 0.5);
      e.k = K.FWD | (Math.random() < 0.06 ? K.RUN : 0);
      e.plan = rand(0.8, 4);
    } else if (r < 0.66) { e.k = K.PECK; e.plan = rand(1.2, 5); }
    else if (r < 0.77) { e.k = K.PREEN; e.plan = rand(1.5, 3.5); }
    else if (r < 0.83) { e.k = K.FLAP; e.plan = rand(0.5, 1.1); }
    else if (r < 0.845) { e.look += rand(-1, 1); e.hop = rand(0.3, 0.9); e.plan = 0; }
    else { e.k = 0; e.plan = rand(0.8, 3.5); }
  }

  canSee(a, b) {
    const o = { x: a.x, y: a.y + 1.1, z: a.z };
    const d = Math.max(0.01, dist(a, b));
    const dir = { x: (b.x - a.x) / d, y: (b.y - 0.4 - a.y) / d, z: (b.z - a.z) / d };
    return rayWorld(o, dir, d) >= d - 0.6;
  }

  /** AI 特工：只凭可见的可疑举动积累怀疑，够了才拔枪。返回 true 表示接管行动。 */
  agentBrain(e, dt) {
    if (!e.target) {
      e.think = (e.think ?? rand(0, 0.5)) - dt;
      if (e.think > 0) return false;
      e.think = 0.5;
      const panicking = [...this.ents.values()].some((o) => !o.agent && o.panic > 0);
      const elapsed = ROUND_TIME - (this.phaseEnd - this.time);
      for (const o of this.ents.values()) {
        if (o === e || o.dead) { e.sus.delete(o.id); continue; }
        if (dist(e, o) > 34 || !this.canSee(e, o)) continue;
        let s = -0.05;
        if (o.gun) s = 1.1;
        else if (o.binoc) s = 0.35;
        else if (o.anim === ANIM.ROLL) s = 0.6;
        else if (o.anim === ANIM.RUN) s = 0.12;
        else if (panicking && o.ground) s = 0.16;
        // 时间越久越焦躁，避免僵局；偶尔也会冤枉平民
        if (Math.random() < 0.004 + elapsed * 0.00005) s += 1.2;
        const v = Math.max(0, (e.sus.get(o.id) ?? 0) + s);
        e.sus.set(o.id, v);
        if (v > 2.2 && e.ammo > 0 && !e.target) {
          e.target = o;
          e.aimT = rand(1.1, 2.2);
          e.giveUp = 6;
        }
      }
      return false;
    }
    const o = e.target;
    e.giveUp -= dt;
    if (o.dead || e.giveUp <= 0 || e.ammo <= 0) {
      e.sus.delete(o.id);
      e.target = null;
      e.k = 0;
      e.plan = 0;
      return false;
    }
    // 瞄准用与玩家相同的镜头规则，转枪速度有限
    const cam = cameraPos(e, e.look, e.pitch);
    const p = { x: o.x, y: o.y + 0.6, z: o.z };
    const wantYaw = yawTo(cam, p);
    const wantPitch = Math.atan2(p.y - cam.y, Math.hypot(p.x - cam.x, p.z - cam.z));
    e.look += Math.max(-4 * dt, Math.min(4 * dt, angleDiff(wantYaw, e.look)));
    e.pitch += Math.max(-3 * dt, Math.min(3 * dt, wantPitch - e.pitch));
    e.strafe = (e.strafe ?? 0) - dt;
    if (e.strafe <= 0) { e.strafe = rand(0.4, 1); e.side = pick([0, K.LEFT, K.RIGHT, K.FWD]); }
    e.k = K.GUN | e.side;
    const see = this.canSee(e, o);
    if (see) e.aimT -= dt;
    else e.k = K.GUN | K.FWD | K.RUN;
    if (see && e.aimT <= 0 && Math.abs(angleDiff(wantYaw, e.look)) < 0.08) {
      this.shoot(e, this.time, 0.045);
      e.aimT = rand(0.7, 1.3);
    }
    return true;
  }

  // ---------- 网络视图 ----------
  lobbyView(p) {
    return {
      t: "lobby", you: p.pid, host: this.host, phase: this.phase, settings: this.settings, result: this.result,
      players: [...this.players.values()].map((q) => ({ pid: q.pid, name: q.name, wins: q.wins, kills: q.kills })),
    };
  }

  worldView() {
    return {
      t: "s", time: this.time, phase: this.phase, round: this.round,
      left: Math.max(0, this.phaseEnd - this.time),
      alive: this.aliveAgents().length,
      total: [...this.ents.values()].filter((e) => e.agent).length,
      e: [...this.ents.values()].sort((a, b) => a.id - b.id).map((e) => [
        e.id, r2(e.x), r2(e.y), r2(e.z), r2(e.yaw), e.anim, (e.gun ? 1 : 0) | (e.binoc ? 2 : 0), e.gun ? r2(e.pitch) : 0,
      ]),
      d: this.drops.map((d) => [r2(d.x), r2(d.y), r2(d.z)]),
    };
  }

  /** 只给本人的状态；存活玩家拿不到任何特工名单。 */
  selfView(p) {
    const e = p.ent;
    if (!e) return { spec: this.aliveAgents().map((a) => [a.id, a.name]) };
    if (e.dead) return { id: e.id, dead: true, kills: e.kills, spec: this.aliveAgents().map((a) => [a.id, a.name]) };
    const { x, y, z, vy, yaw, stamina, ground, rollT, rollCd, rollYaw, anim } = e;
    return {
      id: e.id, seq: p.seq, hp: e.hp, ammo: e.ammo, kills: e.kills, look: e.look,
      body: { x, y, z, vy, yaw, stamina, ground, rollT, rollCd, rollYaw, anim },
    };
  }
}
