import { readRigConfig } from '../godot/rig-config.js';
import { fitPanel, fitWindow, loadGodot } from '../godot/web-shell.js';
import { createTimedDisplay } from '../common/timed-display.js';
import { interpolateCrossing, routePrompt } from './presentation.js';
import { createControls, keyboard } from './input.js';
import { FLOORS, LANTERN_TRIAL, SUMMIT_BEACON, WALLS } from './course.js';

const $ = (id) => document.getElementById(id);
const canvas = /** @type {HTMLCanvasElement} */ ($('arena'));
const text = (name, value) => {
  if ($(name).textContent !== value) $(name).textContent = value;
};
const hide = (name, hidden) => {
  if ($(name).hidden !== hidden) $(name).hidden = hidden;
};
const value = (id, n) => {
  const meter = /** @type {HTMLMeterElement} */ ($(id));
  if (meter.value !== n) meter.value = n;
};
const show = (message) => {
  text('notice', message);
  hide('notice', !message);
};

const cards = {
  lobby: [
    'The Last Crossing',
    'Three villages have gone dark. Follow the mountain pass and find out why the summit beacon was left unlit.',
    'Begin crossing'
  ],
  paused: ['A moment of rest', 'The crossing awaits.', 'Resume'],
  fallen: ['You fell', 'Rise and try the crossing again.', 'Try again'],
  won: [
    'The road is open',
    'The summit warden has fallen. The mountain pass is open.',
    'Cross again'
  ]
};

async function start() {
  const { CONFIG } = await import('../common/config.js');
  const params = new URLSearchParams(location.search);
  const panorama = params.get('panorama') === '1';
  const rig = readRigConfig(CONFIG, panorama ? null : params.get('screen'));
  const debug = params.has('debug');
  const sync = params.get('sync');
  const wall = !panorama && rig.screens > 1 && sync !== 'classic' && !(debug && sync === 'off');
  const strict = wall && sync === 'strict';
  const presentationDelay = strict ? 235 : wall ? 135 : 150;
  const renderRig = panorama
    ? { ...rig, screenId: 1, screens: 1, screenWidth: rig.worldWidth }
    : rig;
  const scale = params.has('scale') ? Number(params.get('scale')) : 1;
  if (![0.25, 0.5, 1].includes(scale)) throw new Error('Use scale=0.25, 0.5 or 1.');
  const fit = params.get('fit') ?? (panorama ? 'window' : 'portrait');
  if (fit !== 'portrait' && fit !== 'window') throw new Error('Use fit=portrait or fit=window.');
  if (panorama) {
    document.body.classList.add('panorama');
    document.body.style.setProperty(
      '--panel-width',
      `${100 * (rig.worldWidth / rig.worldHeight)}dvh`
    );
  }
  if (fit === 'window') {
    document.body.classList.add('window-fit');
    fitWindow(canvas, scale);
  } else {
    fitPanel(canvas, renderRig, scale);
  }
  const driver = params.get('play') === '1';
  const primary = panorama || rig.screenId === Math.ceil(rig.screens / 2);
  const localLink = new URL(location.href);
  localLink.searchParams.set('play', '1');
  $('take').setAttribute('href', localLink.href);
  hide('take', driver);
  hide('controller', driver);
  if (!panorama && primary && rig.screens > 1) {
    const wideLink = new URL(location.href);
    wideLink.searchParams.set('panorama', '1');
    wideLink.searchParams.delete('screen');
    wideLink.searchParams.delete('fit');
    $('panorama').setAttribute('href', wideLink.href);
    hide('panorama', false);
  }
  const browser = /** @type {any} */ (window);
  const socket = browser.io('/crossing', {
    autoConnect: false,
    query: { view: 'display', ...(wall && { wall: '1' }) }
  });
  let phase = 'lobby';
  let claimed = false;
  let sound = false;
  const history = [];
  if (debug) browser.crossingFrames = history;
  if (driver) {
    const controls = createControls(socket, (ready, message) => {
      claimed = ready;
      text('pilot', message);
      hide('begin', !ready);
      hide('controls', !ready);
    });
    keyboard(controls, () => phase);
    $('begin').addEventListener('click', () =>
      controls.command(phase === 'paused' ? 'resume' : 'start')
    );
    canvas.addEventListener('pointerdown', (event) => {
      if (event.button === 0 || event.button === 2)
        controls.action(event.button === 0 ? 'light' : 'heavy');
    });
    canvas.addEventListener('contextmenu', (event) => event.preventDefault());
  }
  $('sound').addEventListener('click', () => {
    sound = !sound;
    $('sound').setAttribute('aria-pressed', String(sound));
    text('sound', sound ? 'Sound on' : 'Sound off');
  });
  const bridge = createTimedDisplay(
    socket,
    {
      ...renderRig,
      presentationDelay,
      floors: FLOORS,
      walls: WALLS,
      trialPoint: LANTERN_TRIAL,
      beaconPoint: SUMMIT_BEACON
    },
    (frame, status, projection, serverTime) => {
      show(status);
      if (!frame) return;
      phase = frame.phase;
      const running = phase === 'running';
      hide('hud', !running || !primary);
      hide('briefing', running || (!primary && !driver));
      hide('story', !running || !primary || !frame.story);
      if (running && primary) {
        hide('combat-cue', !frame.counter);
        const prompt = routePrompt(frame, driver ? 'E' : 'Interact');
        hide('route-prompt', !prompt);
        text('route-prompt', prompt);
        text('story', frame.story ?? '');
        text('route-chapter', frame.chapter.title);
        const atShrine = frame.courtyard && !frame.checkpoint && Math.abs(frame.player.x - 1) < 2.3;
        text('objective', atShrine && driver ? 'Rest at the shrine · E' : frame.objective);
        text('hp', String(frame.player.hp));
        text('flasks', frame.flasks > 1 ? 'Q · 2' : frame.flasks ? 'Q flask' : '');
        value('health', frame.player.hp);
        value('stamina', frame.stamina);
      }
      const boss = frame.enemies.find((enemy) => enemy.id === frame.boss);
      const showBoss = primary && running && boss?.hp > 0;
      hide('boss', !showBoss);
      if (showBoss) {
        text('boss-name', boss.kind === 'warden' ? 'Summit Warden' : 'Gate Captain');
        value('boss-health', boss.hp / boss.maxHp);
      }
      const card = cards[phase];
      if (card && (primary || driver)) {
        text('title', card[0]);
        text(
          'briefing-text',
          phase === 'won' && frame.beacon?.lit
            ? 'You restored the beacon. The villages below can see that the road is open.'
            : phase === 'fallen' && frame.checkpoint
              ? 'Your journey continues from the last checkpoint.'
              : card[1]
        );
        text('begin', card[2]);
        hide('begin', !claimed);
      }
      if (debug) {
        history.push({
          ...frame,
          age: serverTime - frame.presentationTime,
          projection: JSON.parse(projection),
          local: performance.timeOrigin + performance.now()
        });
        if (history.length > 120) history.shift();
      }
    },
    {
      interpolate: interpolateCrossing,
      delay: presentationDelay,
      wall,
      maxHold: strict ? Infinity : 50
    }
  );

  browser.liquidGalaxyMode = 'crossing';
  browser.lastCrossing = {
    ...bridge,
    debug,
    fitWindow: fit === 'window',
    soundEnabled: () => sound
  };
  socket.connect();
  try {
    const executable = '/godot/build/aquarium';
    const Engine = await loadGodot(executable);
    const engine = new Engine({ canvas, executable, canvasResizePolicy: 0, focusCanvas: false });
    await engine.startGame();
    document.title = panorama
      ? 'The Last Crossing · Panorama'
      : `The Last Crossing · Screen ${rig.screenId}/${rig.screens}`;
  } catch (error) {
    socket.disconnect();
    throw error;
  }
}

start().catch((error) => {
  console.error(error);
  show(error.message);
});
