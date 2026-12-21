import { FLOORS, LANTERN_TRIAL, SUMMIT_BEACON, WALLS } from '../../public/crossing/course.js';

export const TICK_HZ = 30;
const START = -32;
const SHRINE = 1;
const EXIT = 69.5;
const GATE_CLEARANCE_TICKS = 16;
const GATES = [
  { x: -2.45, stop: -2.4, width: 7.6, title: 'The Courtyard', objective: 'Clear the courtyard' },
  {
    x: 31.1,
    stop: 30.45,
    width: 4.1,
    title: 'The Captain’s Bridge',
    objective: 'Defeat the gate captain'
  },
  {
    x: 49,
    stop: 48.4,
    width: 7.6,
    title: 'Lantern Keep',
    objective: 'Clear the lantern guard',
    rest: 33.5
  },
  {
    x: 66.3,
    stop: 65.7,
    width: 4.1,
    title: 'The Summit Gate',
    objective: 'Defeat the summit warden',
    rest: 51
  }
];
const ENEMIES = [
  { id: 2, kind: 'scout', x: -20, z: 0.15, hp: 52, sector: 0 },
  { id: 3, kind: 'shield', x: -10.1, z: -1, hp: 78, sector: 0 },
  { id: 4, kind: 'captain', x: 22.3, z: 0.2, hp: 164, sector: 1 },
  { id: 5, kind: 'scout', x: 39.4, z: 1.1, hp: 54, sector: 2 },
  { id: 6, kind: 'shield', x: 45.2, z: -1.5, hp: 92, sector: 2 },
  { id: 7, kind: 'warden', x: 59.6, z: 0.15, hp: 192, sector: 3 }
];
const PARRY_WINDOW = 7;
const RIPOSTE_WINDOW = 24;
const TRIAL_ENEMIES = [
  { id: 8, kind: 'shield', x: 46.7, z: 8.15, hp: 68 },
  { id: 9, kind: 'scout', x: 39.6, z: 8.8, hp: 52 }
];
const TRIAL_TICKS = 25 * TICK_HZ;
const STORY = {
  shrine:
    '“The captain sealed the pass during the flood. Three villages were still below the snow line.”',
  keep: 'A trail of violet lanterns leads away from the road. Someone has kept them burning.',
  trial:
    'The bellkeeper’s seal names the waiting villages. Its silver face fits the socket at the summit.',
  beacon: 'The summit answers. One by one, lights rise from the villages below.'
};

const MOVES = {
  light: { duration: 15, impact: 6, cost: 12, range: 2.55, damage: 27 },
  heavy: { duration: 26, impact: 12, cost: 26, range: 3.0, damage: 48 },
  thrust: { duration: 21, impact: 8, cost: 16, range: 3.55, damage: 32, width: 0.58 },
  crescent: { duration: 26, impact: 11, cost: 23, range: 2.75, damage: 24, width: 2.75 },
  riposte: { duration: 18, impact: 4, cost: 0, range: 3.15, damage: 43 },
  dodge: { duration: 13, cost: 18 },
  evade: { duration: 13 },
  guard: { duration: 28, impact: 16, range: 2.3, damage: 18 },
  breaker: { duration: 34, impact: 21, range: 2.55, damage: 24, guardCost: 25 },
  rush: { duration: 25, impact: 13, range: 2.3, damage: 15 },
  sweep: { duration: 42, impact: 24, range: 4.25, damage: 32 },
  lunge: { duration: 32, impact: 18, range: 3.4, damage: 25 }
};
const PLAYER_ACTIONS = new Set(['light', 'heavy', 'thrust', 'crescent', 'dodge']);

const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
const axis = (v) => (typeof v === 'number' && Number.isFinite(v) ? clamp(v, -1, 1) : 0);
const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const isFloor = (x, z) =>
  FLOORS.some(
    (floor) => x >= floor.left && x <= floor.right && z >= floor.back && z <= floor.front
  );
const isWall = (x, z) =>
  WALLS.some(
    (wall) =>
      Math.abs(x - wall.x) < wall.length / 2 + 0.25 && Math.abs(z - wall.z) < wall.width / 2 + 0.25
  ) ||
  GATES.some(
    (gate) => Math.abs(x - gate.x) < 0.725 && Math.abs(Math.abs(z) - gate.width / 2 - 0.19) < 0.54
  );

export const idleInput = () => ({ x: 0, z: 0, block: false, sprint: false });
export function readInput(data) {
  return {
    x: axis(data?.x),
    z: axis(data?.z),
    block: data?.block === true,
    sprint: data?.sprint === true
  };
}

function fighter(id, kind, x, z, hp) {
  return {
    id,
    kind,
    x,
    y: 0,
    jumpVelocity: 0,
    z,
    hp,
    maxHp: hp,
    facing: kind === 'player' ? 1 : -1,
    action: 'idle',
    since: 0,
    moving: false,
    running: false,
    cooldown: 0,
    stunned: 0,
    reactionReadyAt: 0,
    evadeZ: 0,
    trial: false,
    guardUntil: 0,
    parriedAt: -1,
    counterTarget: 0
  };
}

export class Crossing {
  constructor(session) {
    this.session = session;
    this.tick = 0;
    this.epoch = 0;
    this.phase = 'lobby';
    this.reset(0);
  }

  reset(checkpoint) {
    const trialCleared = checkpoint >= 2 && this.trial?.status === 'cleared';
    this.gameTick = 0;
    this.checkpoint = checkpoint;
    this.reachedCourtyard = checkpoint > 0;
    const spawn = checkpoint > 1 ? GATES[checkpoint].rest : checkpoint ? SHRINE : START;
    this.player = fighter(1, 'player', spawn, 1.2, 100);
    this.stamina = 100;
    this.flasks = trialCleared ? 2 : checkpoint ? 1 : 0;
    this.trial = { status: trialCleared ? 'cleared' : 'ready', until: 0 };
    this.beaconLit = false;
    this.story = null;
    this.counter = null;
    this.camera = { x: this.player.x + 2.1, z: 0 };
    this.enemies = ENEMIES.map(({ id, kind, x, z, hp, sector }) => ({
      ...fighter(id, kind, x, z, hp),
      hp: sector < checkpoint ? 0 : hp,
      sector
    }));
    this.gates = GATES.map((gate, index) => ({
      ...gate,
      openedAt: index < checkpoint ? -30 : null
    }));
    this.events = [];
    this.serial = 0;
  }

  command(action) {
    if (action === 'start' && ['lobby', 'fallen', 'won'].includes(this.phase)) {
      this.epoch += 1;
      this.reset(this.phase === 'fallen' ? this.checkpoint : 0);
      this.phase = 'running';
    } else if (action === 'restart' && this.phase !== 'running') {
      this.epoch += 1;
      this.reset(0);
      this.phase = 'running';
    } else if (action === 'pause' && this.phase === 'running') {
      this.phase = 'paused';
    } else if (action === 'resume' && this.phase === 'paused') {
      this.phase = 'running';
    }
  }

  event(kind, actor) {
    this.events.push({ id: ++this.serial, tick: this.tick, kind, x: actor.x, z: actor.z });
  }

  get courtyardCleared() {
    return this.sectorCleared(0);
  }

  sectorCleared(index) {
    return this.enemies.every((enemy) => enemy.sector !== index || enemy.trial || !enemy.hp);
  }

  updateGates() {
    for (const [index, gate] of this.gates.entries()) {
      if (gate.openedAt === null && this.sectorCleared(index)) gate.openedAt = this.gameTick;
    }
  }

  reachCheckpoint(index) {
    this.checkpoint = index;
    this.flasks = Math.max(1, this.flasks);
    this.player.hp = 100;
    this.stamina = 100;
    this.event('shrine', this.player);
    if (index === 1 || index === 2) this.tell(index === 1 ? 'shrine' : 'keep');
  }

  tell(beat) {
    this.story = { text: STORY[beat], until: this.gameTick + 7 * TICK_HZ };
  }

  canLightBeacon() {
    return (
      !this.beaconLit &&
      this.trial.status === 'cleared' &&
      this.gates.at(-1).openedAt !== null &&
      distance(this.player, SUMMIT_BEACON) <= SUMMIT_BEACON.radius
    );
  }

  canStartTrial() {
    return (
      this.trial.status === 'ready' &&
      this.sectorCleared(2) &&
      distance(this.player, LANTERN_TRIAL) <= LANTERN_TRIAL.radius
    );
  }

  startTrial() {
    this.enemies = this.enemies.filter((enemy) => !enemy.trial);
    for (const { id, kind, x, z, hp } of TRIAL_ENEMIES) {
      this.enemies.push({
        ...fighter(id, kind, x, z, hp),
        sector: 2,
        trial: true,
        cooldown: this.gameTick + (id - 7) * 14
      });
    }
    this.trial = { status: 'active', until: this.gameTick + TRIAL_TICKS };
    this.event('trial', LANTERN_TRIAL);
  }

  updateTrial() {
    if (this.trial.status !== 'active') return;
    const remaining = this.enemies.filter((enemy) => enemy.trial && enemy.hp);
    if (remaining.length === 0) {
      this.trial.status = 'cleared';
      this.flasks = Math.min(2, this.flasks + 1);
      this.tell('trial');
      this.event('shrine', this.player);
    } else if (this.gameTick >= this.trial.until) {
      this.trial.status = 'ready';
      for (const enemy of remaining) {
        enemy.hp = 0;
        this.begin(enemy, 'idle');
      }
    }
  }

  move(actor, dx, dz) {
    const maxX =
      actor.kind === 'player'
        ? (this.gates.find(
            (gate) => gate.openedAt === null || this.gameTick - gate.openedAt < GATE_CLEARANCE_TICKS
          )?.stop ?? 70)
        : this.gates[actor.sector].stop;
    const minX = actor.sector === 3 ? 57.1 : actor.trial ? 39.15 : -Infinity;
    let x = clamp(actor.x + dx, minX, Math.max(actor.x, maxX));
    let z = actor.z + dz;
    if (isWall(x, actor.z)) x = actor.x;
    if (isWall(x, z)) z = actor.z;
    if (actor.kind !== 'player' && !isFloor(x, z)) return;
    if (
      actor.kind === 'player' &&
      actor.action !== 'dodge' &&
      actor.y < 0.45 &&
      this.enemies.some((enemy) => {
        const next = Math.hypot(enemy.x - x, enemy.z - z);
        return enemy.hp > 0 && next < 0.67 && next < distance(enemy, actor);
      })
    )
      return;
    actor.x = x;
    actor.z = z;
    if (actor.kind === 'player' && actor.y === 0 && !isFloor(x, z)) this.fall(actor);
  }

  fall(actor) {
    this.begin(actor, 'falling');
    this.event('fall', actor);
  }

  begin(actor, action) {
    actor.action = action;
    actor.since = this.gameTick;
  }

  active(actor) {
    const move = MOVES[actor.action];
    return move && this.gameTick - actor.since < move.duration;
  }

  inSwordArc(actor, target, range, width = range * 0.83) {
    const d = distance(actor, target);
    return (
      d <= range &&
      (target.x - actor.x) * actor.facing >= -0.2 &&
      Math.abs(target.z - actor.z) < width
    );
  }

  playerHit() {
    const player = this.player;
    const move = MOVES[player.action];
    for (const enemy of this.enemies) {
      if (!enemy.hp || !this.inSwordArc(player, enemy, move.range, move.width)) continue;
      if (player.action === 'riposte' && enemy.id !== player.counterTarget) continue;
      const shielded =
        enemy.kind === 'shield' &&
        enemy.action === 'idle' &&
        this.gameTick >= enemy.stunned &&
        (player.x - enemy.x) * enemy.facing >= 0;
      if (shielded && player.action !== 'heavy') {
        this.event('parry', enemy);
        continue;
      }
      enemy.hp = Math.max(0, enemy.hp - move.damage);
      if (!['captain', 'warden'].includes(enemy.kind) || player.action === 'heavy') {
        enemy.stunned = this.gameTick + (shielded ? 43 : 13);
        this.begin(enemy, 'hurt');
      }
      this.event(enemy.hp ? 'hit' : 'fall', enemy);
      if (!enemy.hp) this.begin(enemy, 'dead');
    }
  }

  turnTowardThreat(player) {
    let closest = 3.8;
    for (const enemy of this.enemies) {
      if (!enemy.hp || Math.abs(enemy.x - player.x) < 0.045) continue;
      const range = distance(player, enemy);
      if (range >= closest) continue;
      closest = range;
      player.facing = Math.sign(enemy.x - player.x);
    }
  }

  updatePlayer(input, requests) {
    const p = this.player;
    p.moving = false;
    p.running = false;
    const age = this.gameTick - p.since;
    if (p.action === 'falling') {
      p.y = -0.021 * age * age;
      if (age >= 20) p.hp = 0;
      return;
    }
    if (p.action === 'jump') {
      this.movePlayer(input, p, true);
      p.jumpVelocity -= 0.032;
      p.y = Math.max(0, p.y + p.jumpVelocity);
      if (p.y === 0) {
        if (isFloor(p.x, p.z)) this.begin(p, 'idle');
        else this.fall(p);
      }
      return;
    }
    if (this.active(p)) {
      if (p.action === 'dodge') this.move(p, p.rollX * 0.36, p.rollZ * 0.36);
      else if (age === MOVES[p.action].impact) this.playerHit();
      return;
    }

    for (const request of requests) {
      if (request === 'interact' && this.canStartTrial()) this.startTrial();
      if (request === 'interact' && this.canLightBeacon()) {
        this.beaconLit = true;
        this.tell('beacon');
        this.event('shrine', SUMMIT_BEACON);
      }
      if (
        request === 'interact' &&
        this.courtyardCleared &&
        !this.checkpoint &&
        Math.abs(p.x - SHRINE) < 2.3
      ) {
        this.reachCheckpoint(1);
      }
      if (request === 'heal' && this.flasks && p.hp < 100) {
        this.flasks -= 1;
        p.hp = Math.min(100, p.hp + 45);
        this.event('shrine', p);
      }
    }

    let action = requests.find((key) => PLAYER_ACTIONS.has(key));
    if (this.counter && this.gameTick >= this.counter.until) this.counter = null;
    const target = this.counter && this.enemies.find((enemy) => enemy.id === this.counter.target);
    if (action === 'light' && target?.hp && distance(p, target) <= MOVES.riposte.range) {
      action = 'riposte';
      p.counterTarget = target.id;
      this.counter = null;
    }
    if (input.x) p.facing = Math.sign(input.x);
    if (!action && requests.includes('jump')) {
      p.jumpVelocity = 0.26;
      p.y = 0.26;
      this.begin(p, 'jump');
      this.event('jump', p);
      this.movePlayer(input, p, true);
      return;
    }
    if (action && this.stamina >= MOVES[action].cost) {
      if (action === 'riposte') p.facing = Math.sign(target.x - p.x) || p.facing;
      else if (!input.x && action !== 'dodge') this.turnTowardThreat(p);
      this.stamina -= MOVES[action].cost;
      if (action === 'dodge') {
        const length = Math.hypot(input.x, input.z);
        p.rollX = length ? input.x / length : p.facing;
        p.rollZ = length ? input.z / length : 0;
      }
      this.begin(p, action);
      this.event(action, p);
      return;
    }

    if (requests.includes('block') && p.action !== 'block') {
      p.guardUntil = this.gameTick + PARRY_WINDOW;
    }
    const next =
      (input.block || (!input.sprint && this.gameTick < p.guardUntil)) && this.stamina > 0
        ? 'block'
        : 'idle';
    if (next === 'block' && !input.x) this.turnTowardThreat(p);
    if (p.action !== next) this.begin(p, next);
    this.movePlayer(input, p, false);
    if (p.action === 'idle') this.stamina = Math.min(100, this.stamina + 0.98);
  }

  movePlayer(input, p, airborne) {
    const length = Math.max(1, Math.hypot(input.x, input.z));
    const speed = p.action === 'block' ? 0.073 : input.sprint ? 0.31 : 0.19;
    p.moving = Boolean(input.x || input.z);
    p.running = !airborne && p.moving && input.sprint && p.action !== 'block';
    if (airborne && input.x) p.facing = Math.sign(input.x);
    this.move(p, (input.x * speed) / length, (input.z * speed) / length);
  }

  checkStrike(enemy, move) {
    const p = this.player;
    if (
      p.action === 'falling' ||
      p.y > 0.8 ||
      !this.inSwordArc(enemy, p, move.range) ||
      (p.action === 'dodge' && this.gameTick - p.since < 10)
    )
      return;
    const guarding = p.action === 'block' && (enemy.x - p.x) * p.facing >= 0;
    if (guarding && this.gameTick - p.since < PARRY_WINDOW && p.parriedAt !== p.since) {
      p.parriedAt = p.since;
      this.stamina = Math.min(100, this.stamina + 14);
      enemy.stunned = this.gameTick + RIPOSTE_WINDOW;
      this.begin(enemy, 'hurt');
      this.counter = { target: enemy.id, until: enemy.stunned };
      this.event('perfect', p);
    } else if (guarding && this.stamina >= (move.guardCost ?? 13)) {
      this.stamina -= move.guardCost ?? 13;
      p.hp = Math.max(0, p.hp - 2);
      this.event('parry', p);
    } else {
      p.hp = Math.max(0, p.hp - move.damage);
      this.event('hurt', p);
    }
  }

  updateEnemy(enemy) {
    enemy.moving = false;
    if (!enemy.hp || this.gameTick < enemy.stunned) return;
    const p = this.player;
    if (enemy.trial && (p.z < 6.65 || p.z > 10.55)) return;
    const d = distance(enemy, p);
    if (this.active(enemy)) {
      const move = MOVES[enemy.action];
      const age = this.gameTick - enemy.since;
      if (enemy.action === 'evade' && age <= 8) this.move(enemy, 0, enemy.evadeZ * 0.19);
      else if (age === move.impact) this.checkStrike(enemy, move);
      return;
    }
    if (enemy.action !== 'idle') this.begin(enemy, 'idle');
    const captain = ['captain', 'warden'].includes(enemy.kind);
    const limit = captain ? 12.5 : 8.6;
    if (d > limit || (enemy.sector && this.gates[enemy.sector - 1].openedAt === null)) return;
    if (enemy.sector >= 2 && p.x < this.gates[enemy.sector].rest) return;
    enemy.facing = Math.sign(p.x - enemy.x) || enemy.facing;
    const threat = MOVES[p.action];
    if (
      (enemy.kind === 'scout' || enemy.kind === 'warden') &&
      ['heavy', 'thrust'].includes(p.action) &&
      threat.impact - (this.gameTick - p.since) >= 4 &&
      this.gameTick >= enemy.reactionReadyAt &&
      this.inSwordArc(p, enemy, threat.range, threat.width)
    ) {
      const away = Math.sign(enemy.z - p.z) || (enemy.id % 2 ? -1 : 1);
      const direction = [away, -away].find((side) => {
        const target = enemy.z + side * 1.5;
        return isFloor(enemy.x, target) && !isWall(enemy.x, target);
      });
      if (direction) {
        enemy.reactionReadyAt = this.gameTick + 65;
        enemy.evadeZ = direction;
        this.begin(enemy, 'evade');
        return;
      }
    }
    if (
      enemy.trial &&
      this.enemies.some(
        (ally) =>
          ally.trial &&
          ally !== enemy &&
          ally.hp &&
          MOVES[ally.action]?.impact !== undefined &&
          this.active(ally)
      )
    ) {
      const lane = p.z + (enemy.id % 2 ? 1.2 : -1.2);
      this.move(enemy, 0, Math.sign(lane - enemy.z) * 0.09);
      enemy.moving = true;
      return;
    }
    const attack = captain
      ? (enemy.kind === 'warden' || enemy.hp <= enemy.maxHp / 2) &&
        (p.moving || d > 3.3) &&
        Math.abs(p.z - enemy.z) < 0.8
        ? 'lunge'
        : 'sweep'
      : enemy.kind === 'shield'
        ? p.action === 'block' && this.stamina < 32
          ? 'breaker'
          : 'guard'
        : 'rush';
    if (d <= MOVES[attack].range * 0.83 && Math.abs(enemy.z - p.z) < 1.55) {
      if (this.gameTick >= enemy.cooldown) {
        this.begin(enemy, attack);
        enemy.cooldown = this.gameTick + MOVES[attack].duration + (captain ? 17 : 23);
        this.event('warning', enemy);
      }
    } else {
      const speed =
        (enemy.kind === 'scout' ? 0.124 : captain && enemy.hp <= enemy.maxHp / 2 ? 0.112 : 0.079) /
        Math.max(d, 0.01);
      enemy.moving = true;
      const startX = enemy.x;
      const startZ = enemy.z;
      const approachZ =
        p.z + (enemy.kind === 'scout' && p.action === 'block' ? (enemy.id % 2 ? 1.2 : -1.2) : 0);
      this.move(enemy, (p.x - enemy.x) * speed, (approachZ - enemy.z) * speed);
      if (Math.hypot(enemy.x - startX, enemy.z - startZ) < 0.015) {
        // Route around masonry using the open center lane before resuming pursuit.
        this.move(enemy, 0, -Math.sign(enemy.z - (enemy.trial ? 8.6 : 0)) * 0.105);
      }
    }
  }

  step(input = idleInput(), requests = []) {
    this.tick += 1;
    this.events = this.events.filter((event) => event.tick > this.tick - 30);
    if (this.phase !== 'running') return;
    this.gameTick += 1;
    this.updateGates();
    this.updatePlayer(input, requests);
    this.reachedCourtyard ||= this.player.x > -24.0;
    for (const [index, gate] of this.gates.entries()) {
      if (
        this.player.action !== 'falling' &&
        gate.rest &&
        index > this.checkpoint &&
        this.player.x >= gate.rest &&
        this.gates[index - 1].openedAt !== null
      ) {
        this.reachCheckpoint(index);
      }
    }
    for (const enemy of this.enemies) this.updateEnemy(enemy);
    if (this.player.hp > 0) this.updateTrial();
    this.updateGates();
    this.camera.x += (clamp(this.player.x + 2.1, -31.0, 67.0) - this.camera.x) * 0.12;
    this.camera.z += (clamp(this.player.z - 3.8, 0, 5.7) - this.camera.z) * 0.12;
    if (this.player.hp <= 0) {
      this.phase = 'fallen';
      this.begin(this.player, 'dead');
    } else if (this.gates.every((gate) => gate.openedAt !== null) && this.player.x > EXIT) {
      this.phase = 'won';
      this.event('shrine', this.player);
    }
  }

  snapshot(time, occupied) {
    const pose = ({
      id,
      kind,
      x,
      y,
      z,
      hp,
      maxHp,
      facing,
      action,
      since,
      moving,
      running,
      trial
    }) => ({
      id,
      kind,
      x,
      y,
      z,
      hp,
      maxHp,
      facing,
      action,
      since,
      moving,
      running,
      trial,
      move: MOVES[action]
    });
    const section = this.gates.reduce(
      (current, gate, index) =>
        index < this.gates.length - 1 && gate.openedAt !== null && this.player.x >= gate.x
          ? index + 1
          : current,
      0
    );
    const firstClosed = this.gates.findIndex((gate) => gate.openedAt === null);
    const objective = !this.reachedCourtyard
      ? 'Reach the courtyard'
      : !this.checkpoint && this.courtyardCleared && this.player.x < 8
        ? 'Rest at the shrine'
        : section === 3 && this.player.x > 52 && this.player.x < 55.3
          ? 'Jump the broken span'
          : firstClosed < 0
            ? 'Cross the summit gate'
            : firstClosed > section
              ? `Enter ${this.gates[firstClosed].title}`
              : this.gates[firstClosed].objective;
    return {
      session: this.session,
      epoch: this.epoch,
      tick: this.tick,
      time,
      phase: this.phase,
      gameTick: this.gameTick,
      occupied,
      camera: { ...this.camera },
      player: pose(this.player),
      enemies: this.enemies.map(pose),
      objective,
      chapter: { number: section + 1, title: this.gates[section].title },
      boss: section === 1 && this.player.x > 13 ? 4 : section === 3 ? 7 : null,
      stamina: Math.round(this.stamina),
      counter: this.counter && this.counter.until > this.gameTick ? this.counter : null,
      checkpoint: this.checkpoint,
      trial: {
        status: this.trial.status,
        available: this.canStartTrial(),
        seconds:
          this.trial.status === 'active'
            ? Math.ceil((this.trial.until - this.gameTick) / TICK_HZ)
            : 0
      },
      beacon: { available: this.canLightBeacon(), lit: this.beaconLit },
      story: this.story && this.story.until > this.gameTick ? this.story.text : '',
      flasks: this.flasks,
      courtyard: this.courtyardCleared,
      gates: this.gates.map((gate) => ({ ...gate })),
      events: this.events.slice()
    };
  }
}
