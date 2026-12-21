import { describe, expect, it } from 'vitest';
import { Crossing, idleInput, readInput } from '../server/crossing/simulation.js';

function walk(game, count, input = idleInput()) {
  for (let i = 0; i < count; i++) game.step(input);
}

function running() {
  const game = new Crossing('test');
  game.command('start');
  return game;
}

describe('The Last Crossing authority', () => {
  it('validates movement and confines the player to the playable route', () => {
    expect(readInput({ x: '1', z: Infinity, block: 'yes' })).toEqual(idleInput());
    const game = running();
    game.player.x = -3;
    game.enemies[0].x = -34;
    game.enemies[1].x = -32;
    walk(game, 20, { ...idleInput(), x: 1, z: 1 });
    expect(game.player.x).toBe(-2.4);
    expect(game.player.z).toBeLessThanOrEqual(3.9);
    expect(game.enemies.at(-1).kind).toBe('warden');
  });

  it('gives attacks anticipation and recovery and lets a heavy stagger a shield guard', () => {
    const game = running();
    const shield = game.enemies[1];
    game.player.x = shield.x - 1.8;
    game.player.z = shield.z;
    shield.cooldown = 1000;
    game.step(idleInput(), ['light']);
    walk(game, 5);
    expect(shield.hp).toBe(78);
    walk(game, 2);
    expect(game.events.some((event) => event.kind === 'parry')).toBe(true);
    expect(shield.hp).toBe(78);
    walk(game, 10);
    game.step(idleInput(), ['heavy']);
    walk(game, 11);
    expect(shield.hp).toBe(78);
    walk(game, 1);
    expect(shield.hp).toBe(30);
    expect(shield.stunned).toBeGreaterThan(game.gameTick);
    expect(game.stamina).toBeLessThan(100);
  });

  it('resolves blocks and dodge invulnerability on the server', () => {
    const game = running();
    const enemy = game.enemies[0];
    game.player.x = enemy.x - 1.5;
    game.player.z = enemy.z;
    enemy.facing = -1;
    game.begin(enemy, 'rush');
    walk(game, 13, { ...idleInput(), block: true });
    expect(game.player.hp).toBe(98);
    expect(game.stamina).toBe(87);

    enemy.x = game.player.x + 1.2;
    game.begin(enemy, 'rush');
    enemy.since -= 12;
    game.step({ ...idleInput(), x: -1 }, ['dodge']);
    expect(game.player.hp).toBe(98);
  });

  it('rewards a timed block with a free riposte against the parried enemy only', () => {
    const game = running();
    const [scout, shield] = game.enemies;
    game.player.x = scout.x - 1.5;
    game.player.z = scout.z;
    shield.x = scout.x + 0.2;
    shield.z = scout.z;
    game.stamina = 57;
    game.begin(scout, 'rush');
    walk(game, 9);
    game.step(idleInput(), ['block']);
    walk(game, 3);
    expect(game.player.hp).toBe(100);
    expect(game.stamina).toBeGreaterThan(70);
    expect(game.events.at(-1).kind).toBe('perfect');
    expect(game.snapshot(0, true).counter.target).toBe(scout.id);
    const stamina = game.stamina;
    game.step(idleInput(), ['light']);
    expect(game.player.action).toBe('riposte');
    expect(game.stamina).toBe(stamina);
    expect(game.snapshot(0, true).player.move.impact).toBe(4);
    walk(game, 4);
    expect(scout.hp).toBe(9);
    expect(shield.hp).toBe(78);
    expect(game.snapshot(0, true).counter).toBeNull();
  });

  it('expires an unused riposte window', () => {
    const game = running();
    const [enemy] = game.enemies;
    game.player.x = enemy.x - 1.5;
    game.player.z = enemy.z;
    game.begin(enemy, 'rush');
    walk(game, 12);
    game.step(idleInput(), ['block']);
    expect(game.snapshot(0, true).counter).not.toBeNull();
    walk(game, 24);
    game.step(idleInput(), ['light']);
    expect(game.player.action).toBe('light');
    expect(game.snapshot(0, true).counter).toBeNull();
  });

  it('saves the shrine, restores it after defeat and finishes beyond the gate', () => {
    const game = running();
    game.enemies[0].hp = 0;
    game.enemies[1].hp = 0;
    game.player.x = 1;
    game.player.hp = 27;
    game.step(idleInput(), ['interact']);
    expect(game.player.hp).toBe(100);
    expect(game.flasks).toBe(1);
    game.player.hp = 30;
    game.step(idleInput(), ['heal']);
    expect(game.player.hp).toBe(75);
    expect(game.flasks).toBe(0);
    game.player.hp = 0;
    game.step();
    expect(game.phase).toBe('fallen');
    game.command('start');
    expect(game.phase).toBe('running');
    expect(game.epoch).toBe(2);
    expect(game.player.x).toBe(1);
    expect(game.enemies.slice(0, 2).map((enemy) => enemy.hp)).toEqual([0, 0]);
    for (const enemy of game.enemies) enemy.hp = 0;
    game.player.x = 70;
    game.step();
    expect(game.phase).toBe('won');
  });

  it('keeps parapets solid and drops the player when stepping off an open ledge', () => {
    const game = running();
    game.player.x = 18;
    game.player.z = 1.4;
    game.enemies.slice(0, 2).forEach((enemy) => (enemy.hp = 0));
    walk(game, 9, { ...idleInput(), z: 1 });
    expect(game.player.z).toBeLessThan(1.8);
    expect(game.player.action).toBe('idle');
    game.player.x = -32;
    game.player.z = 4.17;
    game.step({ ...idleInput(), z: 1 });
    expect(game.player.action).toBe('falling');
    walk(game, 8);
    expect(game.player.y).toBeLessThan(0);
    walk(game, 12);
    expect(game.phase).toBe('fallen');
  });

  it('sprints and jumps the broken span, then retries from the summit checkpoint', () => {
    const game = running();
    const right = { ...idleInput(), x: 1, sprint: true };
    game.step(right);
    expect(game.player.x).toBeCloseTo(-31.69);
    game.enemies.slice(0, -1).forEach((enemy) => (enemy.hp = 0));
    game.player.x = 51.1;
    game.step();
    expect(game.checkpoint).toBe(3);
    walk(game, 60);
    expect(game.enemies.at(-1).x).toBeGreaterThanOrEqual(57.1);
    game.player.x = 53;
    game.step(right, ['jump']);
    walk(game, 13, right);
    expect(game.player.x).toBeGreaterThan(55.3);
    expect(game.player.action).toBe('jump');
    walk(game, 6);
    expect(game.player.y).toBe(0);
    game.player.hp = 0;
    game.step();
    game.command('start');
    expect(game.player.x).toBe(51);
    expect(
      game
        .snapshot(0, true)
        .gates.slice(0, 3)
        .every((gate) => gate.openedAt !== null)
    ).toBe(true);
    expect(game.enemies.at(-1).hp).toBe(192);
  });

  it('holds the player while the gate lifts, then lets them through', () => {
    const game = running();
    game.player.x = -2.6;
    const right = { ...idleInput(), x: 1, sprint: true };
    walk(game, 3, right);
    expect(game.player.x).toBe(-2.4);
    game.enemies[0].hp = game.enemies[1].hp = 0;
    walk(game, 10, right);
    expect(game.player.x).toBe(-2.4);
    walk(game, 10, right);
    expect(game.player.x).toBeGreaterThan(-2);
  });

  it('gives the thrust narrow reach and the crescent a wide strike', () => {
    const game = running();
    const [scout, shield] = game.enemies;
    game.player.x = -20;
    game.player.z = 0;
    scout.x = -17;
    scout.z = 0;
    scout.stunned = 1000;
    shield.x = -18.9;
    shield.z = 2.1;
    shield.stunned = 1000;
    game.step(idleInput(), ['thrust']);
    walk(game, 8);
    expect(scout.hp).toBe(20);
    expect(shield.hp).toBe(78);
    walk(game, 14);
    game.step(idleInput(), ['crescent']);
    walk(game, 11);
    expect(shield.hp).toBe(54);
  });

  it('pauses gameplay while the presentation clock continues', () => {
    const game = running();
    walk(game, 4);
    game.command('pause');
    walk(game, 2);
    expect(game.tick).toBe(6);
    expect(game.gameTick).toBe(4);
    game.command('resume');
    walk(game, 1);
    expect(game.gameTick).toBe(5);
  });

  it('lets the player reach the side bridge and earn the beacon choice without locking the main route', () => {
    const game = running();
    game.enemies.slice(0, 5).forEach((enemy) => (enemy.hp = 0));
    walk(game, 20);
    game.player.x = 42.3;
    game.player.z = 3;
    walk(game, 28, { ...idleInput(), z: 1 });
    expect(game.player.z).toBeGreaterThan(8);
    expect(game.snapshot(0, true).trial.available).toBe(true);
    game.step(idleInput(), ['interact']);
    const rivals = game.enemies.filter((enemy) => enemy.trial);
    expect(rivals).toHaveLength(2);
    expect(game.gates[2].openedAt).not.toBeNull();
    expect(game.snapshot(0, true).trial.seconds).toBe(25);
    const [shield, scout] = rivals;
    game.begin(shield, 'guard');
    scout.x = game.player.x - 1;
    scout.z = game.player.z;
    scout.cooldown = 0;
    game.updateEnemy(scout);
    expect(scout.action).toBe('idle');
    expect(scout.z).toBeGreaterThan(game.player.z);
    rivals.forEach((enemy) => (enemy.hp = 0));
    const flasks = game.flasks;
    game.step();
    expect(game.flasks).toBe(flasks + 1);
    expect(game.snapshot(0, true).story).toContain('seal');
    game.player.x = 67.7;
    game.player.z = -1.3;
    game.step(idleInput(), ['interact']);
    expect(game.beaconLit).toBe(false);
    game.enemies.find((enemy) => enemy.kind === 'warden').hp = 0;
    game.step(idleInput(), ['interact']);
    expect(game.snapshot(0, true).beacon.lit).toBe(true);
    game.player.x = 70;
    game.step();
    expect(game.phase).toBe('won');
  });

  it('lets a timed-out trial be retried without granting the reward', () => {
    const game = running();
    game.enemies.slice(0, 5).forEach((enemy) => (enemy.hp = 0));
    game.player.x = 43;
    game.player.z = 8.6;
    game.step(idleInput(), ['interact']);
    const flasks = game.flasks;
    game.trial.until = game.gameTick + 1;
    game.step();
    expect(game.snapshot(0, true).trial.status).toBe('ready');
    expect(game.flasks).toBe(flasks);
    game.step(idleInput(), ['interact']);
    expect(game.enemies.filter((enemy) => enemy.trial && enemy.hp)).toHaveLength(2);
  });

  it('makes scouts evade committed attacks and shield guards exploit weak blocks', () => {
    const game = running();
    const [scout, shield] = game.enemies;
    game.player.x = scout.x - 2.4;
    game.player.z = scout.z;
    game.step(idleInput(), ['thrust']);
    expect(scout.action).toBe('evade');
    walk(game, 8);
    expect(scout.hp).toBe(52);
    expect(Math.abs(scout.z - game.player.z)).toBeGreaterThan(0.58);

    game.player.x = shield.x - 1.4;
    game.player.z = shield.z;
    game.stamina = 22;
    game.begin(game.player, 'block');
    game.updateEnemy(shield);
    expect(shield.action).toBe('breaker');
  });
});
