import { describe, expect, it } from 'vitest';
import { ServerClock, SnapshotBuffer } from '../public/common/snapshot-timeline.js';
import { interpolateCrossing } from '../public/crossing/presentation.js';
import { wallLimits } from '../server/crossing/wall.js';

const packet = (tick, time, extra = {}) => ({
  session: 'crossing',
  epoch: 1,
  tick,
  time,
  gameTick: tick,
  camera: { x: tick },
  player: { id: 1, x: tick, z: tick * 0.5, action: tick === 1 ? 'idle' : 'heavy' },
  enemies: [{ id: 2, x: 3 - tick, z: 0 }],
  ...extra
});

describe('crossing presentation time', () => {
  it('uses the low-RTT probe and slews the estimate', () => {
    const clock = new ServerClock();
    clock.observe(0, 100, 150);
    expect(clock.read(200)).toBe(300);
    clock.observe(205, 215, 300);
    expect(clock.read(220)).toBe(318);
  });

  it('shares positions, camera, and animation time with out-of-order delivery', () => {
    const a = new SnapshotBuffer({ delay: 200 });
    const b = new SnapshotBuffer({ delay: 200 });
    const left = packet(1, 100),
      right = packet(2, 200);
    for (const p of [left, right]) a.push(p);
    for (const p of [right, left]) b.push(p);
    expect(b.push(right)).toBe(false);
    const frame = interpolateCrossing(a.bracket(350));
    expect(frame).toEqual(interpolateCrossing(b.bracket(350)));
    expect(frame.player).toMatchObject({ x: 1.5, z: 0.75, action: 'idle' });
    expect(frame.camera.x).toBe(1.5);
    expect(frame.gameTick).toBe(1.5);
    expect(interpolateCrossing(b.bracket(400)).player.action).toBe('heavy');
  });

  it('holds long gaps, bounds history, and never blends between attempts', () => {
    const buffer = new SnapshotBuffer({ delay: 100 });
    buffer.push(packet(1, 100));
    buffer.push(packet(2, 800));
    expect(buffer.bracket(600).time).toBe(100);
    buffer.push(packet(3, 810, { epoch: 2 }));
    expect(buffer.push(packet(4, 820))).toBe(false);
    expect(buffer.bracket(1000).left.epoch).toBe(2);
    for (let i = 4; i < 70; i++) buffer.push(packet(i, 810 + i * 10, { epoch: 2 }));
    expect(buffer.frames).toHaveLength(48);
  });

  it('places separate displays on the same frame grid and obeys the wall limit', () => {
    const a = new SnapshotBuffer({ delay: 235, frameStep: 1000 / 60 });
    const b = new SnapshotBuffer({ delay: 235, frameStep: 1000 / 60 });
    for (const timeline of [a, b]) {
      timeline.push(packet(1, 100));
      timeline.push(packet(2, 200));
    }
    expect(a.bracket(399).time).toBe(b.bracket(400).time);
    const limited = a.bracket(600, 178);
    expect(limited.time).toBeLessThanOrEqual(178);
    expect(a.bracket(600, 155).time).toBe(limited.time);
  });

  it('lets responsive displays catch up when a peer misses its frame budget', () => {
    const buffer = new SnapshotBuffer({ delay: 135, maxHold: 50 });
    buffer.push(packet(1, 100));
    buffer.push(packet(2, 150));
    buffer.push(packet(3, 200));
    expect(buffer.bracket(350, 110).target).toBe(165);
    expect(buffer.bracket(350, 180).target).toBe(180);
    expect(buffer.bracket(350, 250).target).toBe(215);
  });

  it('limits the lead over live displays and releases stale participants', () => {
    const displays = [
      ['center', { time: 1100, received: 1400 }],
      ['left', { time: 910, received: 1320 }],
      ['right', { time: 450, received: 500 }]
    ];
    expect(wallLimits(displays, 1500)).toEqual([
      { id: 'right', limit: 525 },
      { id: 'left', limit: 985 }
    ]);
    expect(wallLimits(displays, 1710)).toEqual([
      { id: 'left', limit: 985 },
      { id: 'center', limit: 1175 }
    ]);
    expect(wallLimits(displays, 2530)).toEqual([]);
  });
});
