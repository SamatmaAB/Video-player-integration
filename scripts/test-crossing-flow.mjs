import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const current = 'window.crossingFrames?.at(-1)';

function network(delay, jitter, dropEvery = 19) {
  return `(() => {
    Object.defineProperty(window, 'io', {
      configurable: true,
      set(io) {
        Object.defineProperty(window, 'io', { configurable: true, value: (...args) => {
          const socket = io(...args);
          const on = socket.on.bind(socket);
          let arrivals = 0;
          socket.on = (name, receive) => on(name, name !== 'snapshot' ? receive : (packet) => {
            const i = ++arrivals;
            if (i % ${dropEvery} !== 0) setTimeout(() => {
              if (socket.connected) receive(packet);
            }, ${delay} + (i * 31) % (${jitter} + 1));
          });
          return socket;
        }});
      }
    });
  })()`;
}

export async function testCrossingWall({
  open,
  until,
  delay,
  baseline = false,
  responsive = false
}) {
  const pages = [];
  const scale = Number(process.env.GODOT_TEST_SCALE || 0.5);
  const sync = baseline ? (responsive ? '&sync=strict' : '&sync=off') : '';
  try {
    for (let id = 1; id <= 3; id++) {
      const control = id === 2 ? '&play=1' : '';
      const impairment = responsive
        ? ''
        : id === 1
          ? network(15, 39)
          : id === 3
            ? network(35, 175, 7)
            : '';
      const page = await open(
        `/crossing/?screen=${id}&scale=${scale}&debug${control}${sync}`,
        false,
        impairment
      );
      pages.push(page);
      await until(() => page.eval(`Boolean(${current}?.projection?.[1])`), `tile ${id}`);
    }
    const center = pages[1];
    await until(() => center.eval('!document.querySelector("#begin").hidden'), 'wall controls');
    await center.eval('document.querySelector("#begin").click()');
    await until(
      async () =>
        (
          await Promise.all(pages.map((page) => page.eval(`${current}?.phase === 'running'`)))
        ).every(Boolean),
      'running wall'
    );
    const startTime = await center.eval(`(() => {
      const key = (type, code) => window.dispatchEvent(new KeyboardEvent(type, {code}));
      key('keydown', 'KeyD');
      setTimeout(() => { key('keyup', 'KeyD'); key('keydown', 'KeyA'); }, 1900);
      setTimeout(() => key('keyup', 'KeyA'), 4100);
      return performance.timeOrigin + performance.now();
    })()`);
    await delay(4300);
    const histories = await Promise.all(
      pages.map((page) =>
        page.eval(`window.crossingFrames.filter(f => f.phase === 'running').map(f => ({
      at: f.local, time: f.presentationTime, age: f.age, x:f.player.x, px:f.projection[1]?.[0]
    }))`)
      )
    );
    const first = Math.max(startTime, ...histories.map((frames) => frames[0].at));
    const last = Math.min(startTime + 4300, ...histories.map((frames) => frames.at(-1).at));
    const skew = [];
    const seams = [];
    const controlAge = [];
    for (let time = first; time <= last; time += 33) {
      const shown = histories.map((frames) => frames.findLast((frame) => frame.at <= time));
      if (shown.some((frame) => !Number.isFinite(frame.px))) continue;
      controlAge.push(shown[1].age);
      skew.push(Math.max(...shown.map((f) => f.time)) - Math.min(...shown.map((f) => f.time)));
      for (let i = 1; i < shown.length; i++) {
        seams.push(Math.abs(shown[i - 1].px - shown[i].px - 1) * 1080 * scale);
      }
    }
    function p95(values) {
      const sorted = values.toSorted((a, b) => a - b);
      return Number(sorted[Math.floor((sorted.length - 1) * 0.95)].toFixed(1));
    }
    assert(skew.length >= 10, 'enough common timestamps to measure the wall');
    assert(
      histories.every(
        (frames) => Math.max(...frames.map((f) => f.x)) - Math.min(...frames.map((f) => f.x)) > 1
      ),
      'movement reached every tile'
    );
    console.log(
      JSON.stringify({
        baseline,
        scale,
        samples: skew.length,
        p95ControlPresentationAgeMs: p95(controlAge),
        p95SkewMs: p95(skew),
        p95SeamPixels: p95(seams)
      })
    );
    if (!baseline && process.env.GODOT_TEST_WALL_RECONNECT === '1') {
      const tick = await center.eval(`${current}.tick`);
      await pages.pop().close();
      await until(
        () => center.eval(`${current}.tick > ${tick + 5}`),
        'wall continues with a tile gone'
      );
      const returning = await open(`/crossing/?screen=3&scale=${scale}&debug`);
      pages.push(returning);
      await until(
        () => returning.eval(`${current}?.tick > ${tick} && ${current}.phase === 'running'`),
        'returning tile rejoins the game'
      );
      console.log('Wall continues after a display closes and the display can rejoin.');
    }
  } finally {
    for (const page of pages) await page.close();
  }
}

export async function testCrossing({ open, screens, output, until, delay }) {
  const displays = [];
  const center = Math.ceil(screens / 2);
  const scale = Number(process.env.GODOT_TEST_SCALE || 0.5);
  const prefix = `crossing-${screens}`;
  let active;
  let pressed = [];
  let timelineSamples = 0;
  let maxObservedSkew = 0;
  let parryStarted = false;
  let riposteVerified = false;
  const startTime = Date.now();
  const tryTrial = process.env.GODOT_TEST_TRIAL === '1';

  async function keys(codes) {
    const lateral = codes.filter((code) => code === 'KeyW' || code === 'KeyS');
    if (codes.join() === pressed.join() && !lateral.length) return;
    const added = codes.filter((code) => !pressed.includes(code) || lateral.includes(code));
    const removed = pressed.filter((code) => !codes.includes(code));
    pressed = codes;
    await active.eval(`(() => {
      clearTimeout(window.crossingLateralRelease);
      for (const code of ${JSON.stringify(removed)}) window.dispatchEvent(new KeyboardEvent('keyup', {code}));
      for (const code of ${JSON.stringify(added)}) window.dispatchEvent(new KeyboardEvent('keydown', {code}));
      window.crossingLateralRelease = setTimeout(() => {
        for (const code of ${JSON.stringify(lateral)}) window.dispatchEvent(new KeyboardEvent('keyup', {code}));
      }, 105);
    })()`);
  }
  const tap = (code) =>
    active.eval(`(() => {
    window.dispatchEvent(new KeyboardEvent('keydown', {code: '${code}'}));
    window.dispatchEvent(new KeyboardEvent('keyup', {code: '${code}'}));
  })()`);

  async function capture(label, page = active) {
    const { data } = await page.send('Page.captureScreenshot', { format: 'png' });
    await writeFile(join(output, `${prefix}-${label}.png`), Buffer.from(data, 'base64'));
  }

  function movement(x, z, tolerance = 0.34) {
    return [
      ...(Math.abs(x) > tolerance ? [x > 0 ? 'KeyD' : 'KeyA'] : []),
      ...(Math.abs(z) > 0.34 ? [z > 0 ? 'KeyS' : 'KeyW'] : [])
    ];
  }

  async function approach(frame, x, z) {
    await keys(movement(x - frame.player.x, z - frame.player.z));
  }

  async function fight(frame, enemy) {
    const x = enemy.x - frame.player.x;
    const z = enemy.z - frame.player.z;
    if (Math.hypot(x, z) > 2.72 || Math.abs(z) > 1.9) {
      const [minZ, maxZ] = enemy.trial
        ? [7.2, 9.55]
        : ['captain', 'warden'].includes(enemy.kind)
          ? [-1.05, 1.05]
          : [-2.2, 2.55];
      const targetZ = Math.max(minZ, Math.min(maxZ, enemy.z));
      await keys(movement(x, targetZ - frame.player.z));
      return;
    }
    if (!tryTrial && screens === 1 && enemy.kind === 'scout' && !riposteVerified) {
      await keys([]);
      if (!parryStarted) {
        parryStarted = true;
        await active.eval(`(() => {
          const key = (type, code) => window.dispatchEvent(new KeyboardEvent(type, {code}));
          let triedSince = -1;
          const timer = setInterval(() => {
            const frame = ${current};
            const scout = frame?.enemies[0];
            if (frame?.counter && !document.querySelector('#combat-cue').hidden) {
              key('keydown', 'KeyJ');
              key('keyup', 'KeyJ');
              clearInterval(timer);
            } else if (scout?.action === 'rush' && scout.since !== triedSince &&
              scout.move.impact - (frame.gameTick - scout.since) <= 9) {
              triedSince = scout.since;
              key('keydown', 'ShiftLeft');
              key('keyup', 'ShiftLeft');
            }
          }, 16);
        })()`);
      }
      if (frame.events.some((event) => event.kind === 'riposte') && enemy.hp < 52) {
        riposteVerified = true;
        console.log('Timed block → perfect parry → riposte verified in the Web game');
        await capture('riposte');
      }
      return;
    }
    const block =
      ['rush', 'guard', 'sweep', 'lunge', 'breaker'].includes(enemy.action) &&
      frame.gameTick - enemy.since < 25;
    await keys(block ? ['ShiftLeft'] : []);
    if (frame.player.hp < 60 && frame.flasks) await tap('KeyQ');
    if (block || !['idle', 'block'].includes(frame.player.action)) return;
    if (tryTrial && enemy.kind === 'scout' && frame.stamina >= 12) await tap('KeyJ');
    else if (frame.stamina >= 26) await tap('KeyK');
    else if (enemy.kind !== 'shield' && frame.stamina >= 12) await tap('KeyJ');
  }

  try {
    for (let id = 1; id <= screens; id++) {
      const play = id === center ? '&play=1' : '';
      const page = await open(
        `/crossing/?screen=${id}&scale=${scale}&debug${play}`,
        false,
        id === center ? '' : network(25 + id * 8, 50)
      );
      displays.push(page);
      await until(
        () => page.eval(`${current}?.phase === 'lobby'`),
        `crossing display ${id}/${screens}`,
        60000
      );
      if (id === center) active = page;
    }
    await active.send('Page.bringToFront');
    await until(
      () => active.eval('document.querySelector("#begin")?.hidden === false'),
      'single player ready'
    );
    await capture('title');
    await active.eval('document.querySelector("#begin").click()');
    await until(() => active.eval(`${current}?.phase === 'running'`), 'enter the route');
    for (const [key, move] of [
      ['KeyL', 'thrust'],
      ['KeyI', 'crescent']
    ]) {
      await tap(key);
      await until(() => active.eval(`${current}?.player.action === '${move}'`), move);
      await until(() => active.eval(`${current}?.player.action === 'idle'`), `${move} recovery`);
    }
    await keys(['ShiftLeft', 'KeyD']);
    await until(() => active.eval(`${current}.player.running`), 'Shift with movement sprints');
    await until(() => active.eval(`${current}.player.x > -28`), 'player movement');
    await keys([]);
    await tap('Escape');
    await until(
      async () =>
        (
          await Promise.all(displays.map((page) => page.eval(`${current}?.phase === 'paused'`)))
        ).every(Boolean),
      'shared paused state'
    );
    const projected = await Promise.all(
      displays.map((page) => page.eval(`${current}.projection[1]`))
    );
    for (let i = 1; i < projected.length; i++) {
      assert(
        Math.abs(projected[i - 1][0] - projected[i][0] - 1) < 0.001,
        'player projection shares the seam'
      );
      assert(Math.abs(projected[i - 1][1] - projected[i][1]) < 0.001, 'player elevation agrees');
    }
    await tap('Escape');
    await until(() => active.eval(`${current}?.phase === 'running'`), 'resume');
    let shrineCapture = false;
    let bridgeCapture = false;
    let jumpedGap = false;
    let trialWaypoint = 0;
    let trialStarted = false;
    let trialCapture = false;
    let leaveTrialWaypoint = 0;
    const trialPath = [
      [42.3, 3.55],
      [42.3, 7.65],
      [43, 8.55]
    ];
    const exitTrialPath = [
      [42.3, 7.6],
      [42.3, 4.4],
      [42.3, 3.25]
    ];
    let stage = '';
    await until(
      async () => {
        const frame = await active.eval(current);
        if (frame.phase === 'won') return true;
        if (frame.phase === 'fallen')
          throw new Error(
            `The swordsman fell at ${frame.player.x} while ${frame.objective}. Enemy HP: ${frame.enemies.map((e) => e.hp).join(', ')}.`
          );
        const targets = frame.enemies.filter((enemy) => enemy.hp > 0);
        const enemy = targets[0];
        if (frame.objective !== stage) {
          stage = frame.objective;
          console.log(`${screens} screens · ${stage}`);
        }
        if (!shrineCapture && frame.checkpoint) {
          shrineCapture = true;
          await capture('shrine');
        }
        if (!bridgeCapture && frame.player.x > 15.5) {
          bridgeCapture = true;
          await capture('bridge');
        }
        if (frame.courtyard && !frame.checkpoint) {
          if (Math.abs(frame.player.x - 1) < 1.7) await tap('KeyE');
          await approach(frame, 1, 1.1);
        } else if (
          tryTrial &&
          frame.enemies.filter(({ id }) => id === 5 || id === 6).every((guard) => !guard.hp) &&
          (frame.trial.status !== 'cleared' || leaveTrialWaypoint < exitTrialPath.length)
        ) {
          if (frame.trial.status === 'active') {
            if (!trialCapture) {
              trialCapture = true;
              await capture('bellkeeper-trial');
            }
            const rival = frame.enemies
              .filter((actor) => actor.trial && actor.hp)
              .sort(
                (a, b) =>
                  Math.hypot(a.x - frame.player.x, a.z - frame.player.z) -
                  Math.hypot(b.x - frame.player.x, b.z - frame.player.z)
              )[0];
            if (rival) await fight(frame, rival);
          } else if (frame.trial.status === 'cleared') {
            const [x, z] = exitTrialPath[leaveTrialWaypoint];
            if (Math.hypot(x - frame.player.x, z - frame.player.z) <= 0.55) leaveTrialWaypoint++;
            else await approach(frame, x, z);
          } else if (frame.trial.available) {
            await keys([]);
            await tap('KeyE');
            trialStarted = true;
          } else if (trialWaypoint < trialPath.length) {
            const [x, z] = trialPath[trialWaypoint];
            if (Math.hypot(x - frame.player.x, z - frame.player.z) <= 0.55) trialWaypoint++;
            else await approach(frame, x, z);
          } else {
            throw new Error(
              'Could not reach the Bellkeeper’s Trial after following the marked path'
            );
          }
        } else if (!frame.enemies[2].hp && frame.player.x >= 13.5 && frame.player.x < 33.4) {
          await approach(frame, 34, 0);
        } else if (!jumpedGap && frame.player.x >= 50 && frame.player.x < 55.3) {
          if (frame.player.x < 51.2) {
            await approach(frame, 51.8, 0);
          } else {
            await keys([]);
            await until(
              () =>
                active.eval(`${current}?.player.action === 'idle' && !${current}.player.moving`),
              'stop at the summit checkpoint',
              5000
            );
            await keys(['KeyD', 'ShiftLeft']);
            await tap('Space');
            await until(
              () => active.eval(`${current}?.player.action === 'jump'`),
              'jump starts',
              5000
            );
            await until(
              () => active.eval(`${current}?.player.x > 55.4 && ${current}.player.y === 0`),
              'land across the broken span',
              6000
            );
            await keys([]);
            jumpedGap = true;
          }
        } else if (enemy) {
          await fight(frame, enemy);
        } else if (tryTrial && !frame.beacon.lit) {
          if (frame.beacon.available) {
            await keys([]);
            await tap('KeyE');
          } else if (Math.abs(frame.player.z + 1.15) > 0.38) {
            await keys(movement(0, -1.15 - frame.player.z));
          } else {
            await approach(frame, 67.2, -1.15);
          }
        } else {
          await approach(frame, 70.3, 0.3);
        }
        if (displays.length > 1 && timelineSamples < 40) {
          const stamps = await Promise.all(
            displays.map((page) => page.eval(`${current}?.presentationTime`))
          );
          if (stamps.every(Number.isFinite)) {
            timelineSamples += 1;
            maxObservedSkew = Math.max(maxObservedSkew, Math.max(...stamps) - Math.min(...stamps));
          }
        }
        await delay(30);
        return false;
      },
      'complete all four chapters and cross the summit gate',
      tryTrial ? 210000 : 150000
    );
    await keys([]);
    await until(
      async () =>
        (await Promise.all(displays.map((page) => page.eval(`${current}?.phase === 'won'`)))).every(
          Boolean
        ),
      'synchronized victory'
    );
    await capture('victory');
    if (tryTrial) {
      assert(trialStarted, 'the timed duel was started');
      const ending = await active.eval(
        `({trial: ${current}.trial.status, beacon: ${current}.beacon.lit})`
      );
      assert.deepEqual(ending, { trial: 'cleared', beacon: true });
      console.log('Bellkeeper’s Trial, summit beacon and alternate ending verified.');
    }
    assert(jumpedGap, 'the browser jumped across the broken span');
    assert((await active.eval(`${current}.gates`)).every((gate) => gate.openedAt !== null));
    if (!tryTrial && screens === 1)
      assert(riposteVerified, 'timed parry and riposte were exercised');
    console.log(
      JSON.stringify({
        screens,
        scale,
        won: true,
        checkpoint: shrineCapture,
        timelineSamples,
        maxSampledSkewMs: Math.round(maxObservedSkew),
        elapsedMs: Date.now() - startTime
      })
    );
  } finally {
    if (active) await keys([]).catch(() => {});
    for (const page of displays) await page.close();
  }
}
export async function testCrossingController({ open, until }) {
  const display = await open('/crossing/?screen=1&scale=0.5&debug');
  let remote;
  try {
    remote = await open('/crossing/controller/');
    await remote.send('Emulation.setDeviceMetricsOverride', {
      width: 390,
      height: 740,
      deviceScaleFactor: 1,
      mobile: true
    });
    await remote.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 2 });
    await until(
      () => remote.eval('document.querySelector("#begin")?.disabled === false'),
      'controller seat'
    );
    await remote.eval('document.querySelector("#begin").click()');
    await until(() => display.eval(`${current}?.phase === 'running'`), 'controller started run');
    async function touch(selector, horizontal = 0.5) {
      const point = await remote.eval(`(() => {
        const el = document.querySelector('${selector}');
        el.scrollIntoView({block: 'nearest'});
        const box = el.getBoundingClientRect();
        return {x: box.left + box.width * ${horizontal}, y: box.top + box.height * .5};
      })()`);
      await remote.send('Input.dispatchTouchEvent', {
        type: 'touchStart',
        touchPoints: [{ ...point, id: 1 }]
      });
    }
    const release = () =>
      remote.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await touch('#stick', 0.79);
    await until(() => display.eval(`${current}?.player.x > -30.5`), 'touch movement');
    await release();
    await touch('[data-action="light"]');
    await release();
    await until(
      () => display.eval(`window.crossingFrames.some(frame => frame.player.action === 'light')`),
      'touch slash'
    );
    await remote.eval('document.querySelector("#pause").click()');
    await until(() => display.eval(`${current}?.phase === 'paused'`), 'controller pause');
    console.log('Crossing touch controller passed movement, slash and pause.');
  } finally {
    if (remote) await remote.close();
    await display.close();
  }
}
export async function testCrossingResize({ open, until }) {
  const windows = [];
  const metrics = (width, height) => ({ width, height, deviceScaleFactor: 1, mobile: false });
  const read = `(() => {
    const canvas = document.querySelector('canvas');
    const overlay = document.querySelector('#briefing');
    if (!canvas || !overlay) return null;
    const r = canvas.getBoundingClientRect();
    const card = overlay.getBoundingClientRect();
    return {
      css: [r.width, r.height], pixels: [canvas.width, canvas.height],
      player: ${current}?.projection?.[1], tick: ${current}?.tick,
      cardInside: overlay.hidden || (card.left >= r.left && card.right <= r.right &&
        card.top >= r.top && card.bottom <= r.bottom)
    };
  })()`;
  try {
    for (const screen of [1, 2]) {
      const page = await open(`/crossing/?screen=${screen}&fit=window&scale=0.5&debug`);
      windows.push(page);
      await until(() => page.eval(`Boolean(${current}?.projection?.[1])`), 'window-fit Web render');
    }
    for (const [width, height] of [
      [640, 400],
      [330, 540]
    ]) {
      const previous = await Promise.all(windows.map((page) => page.eval(`${current}.tick`)));
      await Promise.all(
        windows.map((page) =>
          page.send('Emulation.setDeviceMetricsOverride', metrics(width, height))
        )
      );
      const aligned = await until(async () => {
        const frames = await Promise.all(windows.map((page) => page.eval(read)));
        if (
          !frames.every(
            (frame, i) =>
              frame?.tick > previous[i] &&
              frame.css[0] === width &&
              frame.css[1] === height &&
              frame.pixels[0] === width / 2 &&
              frame.pixels[1] === height / 2 &&
              frame.player &&
              frame.cardInside
          )
        )
          return false;
        const [left, right] = frames.map(({ player }) => player);
        return (
          Math.abs(left[0] - right[0] - 1) < 0.002 && Math.abs(left[1] - right[1]) < 0.002 && frames
        );
      }, `full window and aligned seams at ${width}×${height}`);
      console.log('Window-fit', width, height, JSON.stringify(aligned));
    }
    const portrait = await open('/crossing/?screen=2&fit=portrait&scale=0.5&debug');
    windows.push(portrait);
    await portrait.send('Emulation.setDeviceMetricsOverride', metrics(640, 400));
    const fixed = await until(async () => {
      const frame = await portrait.eval(read);
      return frame?.tick > 0 && frame.css[0] === 225 && frame.css[1] === 400 && frame;
    }, 'portrait fallback in a wide window');
    assert.deepEqual(fixed.pixels, [540, 960]);
    assert.equal(fixed.cardInside, true);
    console.log('Portrait framing and menu containment passed.');
  } finally {
    for (const page of windows) await page.close();
  }
}

export async function testCrossingPanorama({ open, until, output }) {
  const pages = [];
  try {
    for (const route of [
      '/crossing/?screen=1&scale=0.25&debug',
      '/crossing/?panorama=1&fit=portrait&scale=0.25&play=1&debug'
    ]) {
      const page = await open(route);
      pages.push(page);
      await until(() => page.eval(`Boolean(${current}?.projection?.[1])`), route);
    }
    const [tile, panorama] = pages;
    const config = await panorama.eval(`(() => {
      const canvas = document.querySelector('canvas');
      const rig = JSON.parse(window.lastCrossing.ready());
      return [rig.screens, rig.screenWidth, canvas.width, canvas.height, document.querySelectorAll('canvas').length];
    })()`);
    assert.deepEqual(config, [1, 3240, 810, 480, 1]);
    const position = `${current}.projection[1]`;
    const [tilePoint, panoramaPoint] = await Promise.all(pages.map((page) => page.eval(position)));
    assert(
      Math.abs(tilePoint[0] / 3 - panoramaPoint[0]) < 0.001,
      'wide projection matches the tile'
    );
    assert(Math.abs(tilePoint[1] - panoramaPoint[1]) < 0.001, 'vertical projection is preserved');
    await until(
      () => panorama.eval('document.querySelector("#begin")?.hidden === false'),
      'panorama control seat'
    );
    await panorama.eval('document.querySelector("#begin").click()');
    await until(() => panorama.eval(`${current}?.phase === 'running'`), 'panorama starts the game');
    await panorama.eval("window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyD' }))");
    await until(() => panorama.eval(`${current}.player.x > -28`), 'panorama controls the player');
    await panorama.eval("window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyD' }))");
    await until(() => tile.eval(`${current}.player.x > -28`), 'tile receives the same movement');
    const { data } = await panorama.send('Page.captureScreenshot', { format: 'png' });
    await writeFile(join(output, 'crossing-panorama.png'), Buffer.from(data, 'base64'));
    console.log(
      'Panorama uses one canvas, matches the rig projection and controls the shared game.'
    );
  } finally {
    for (const page of pages) await page.close();
  }
}
