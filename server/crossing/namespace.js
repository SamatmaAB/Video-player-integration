import { randomUUID } from 'node:crypto';
import { performance } from 'node:perf_hooks';
import { Crossing, idleInput, readInput, TICK_HZ } from './simulation.js';
import { wallLimits } from './wall.js';

const ACTIONS = new Set([
  'light',
  'heavy',
  'thrust',
  'crescent',
  'dodge',
  'jump',
  'interact',
  'heal',
  'block'
]);

export function attachCrossing(io) {
  const game = new Crossing(randomUUID());
  const namespace = io.of('/crossing');
  const interval = 1000 / TICK_HZ;
  let seat;
  let last = performance.now();
  let stamp = last;
  let debt = 0;
  let recent = [];
  const displayProgress = new Map();
  const snapshot = () => game.snapshot(stamp, Boolean(seat?.socket));

  const timer = setInterval(() => {
    const now = performance.now();
    debt = Math.min(debt + now - last, interval * 4);
    last = now;
    if (seat && !seat.socket && now >= seat.expires) seat = undefined;
    const input = seat?.socket && now - seat.inputAt < 350 ? seat.input : idleInput();
    let stepped = false;
    let status = false;
    while (debt >= interval) {
      debt -= interval;
      stamp = now - debt;
      const requests = seat?.requests.filter((r) => r.expires > now) ?? [];
      const consumed = requests.length && game.phase === 'running' && !game.active(game.player);
      game.step(input, consumed ? requests.map((r) => r.action) : []);
      if (seat) seat.requests = consumed ? [] : requests;
      stepped = true;
      status ||= game.tick % 2 === 0;
    }
    if (!stepped) return;
    const state = snapshot();
    namespace.to('displays').volatile.emit('snapshot', state);
    if (recent.at(-1)?.epoch !== state.epoch) {
      recent = [];
      displayProgress.clear();
    }
    namespace.to('wall').volatile.emit('snapshot', {
      ...state,
      history: recent.slice(),
      wallLimits: wallLimits(displayProgress, now)
    });
    recent.push(state);
    if (recent.length > 2) recent.shift();
    if (status) namespace.to('controllers').volatile.emit('snapshot', state);
  }, interval / 2);
  timer.unref();

  namespace.on('connection', (socket) => {
    const display = socket.handshake.query.view === 'display';
    const wall = display && socket.handshake.query.wall === '1';
    socket.join(wall ? 'wall' : display ? 'displays' : 'controllers');
    const ownsSeat = () => seat?.socket === socket.id;
    socket.emit('snapshot', snapshot());
    if (wall) {
      socket.on('wall-presented', (time, epoch) => {
        const now = performance.now();
        if (epoch === game.epoch && typeof time === 'number' && time > now - 2200 && time <= now) {
          displayProgress.set(socket.id, { time, received: now });
        }
      });
      socket.on('wall-hidden', () => displayProgress.delete(socket.id));
    }
    socket.on('clock', (reply) => {
      if (typeof reply === 'function') reply(performance.now());
    });
    socket.on('join', (request, reply) => {
      if (typeof reply !== 'function') return;
      const token = request?.token;
      if (
        seat &&
        !ownsSeat() &&
        (!token || token !== seat.token) &&
        (seat.socket || seat.expires > performance.now())
      ) {
        return reply({ error: 'The swordsman is controlled in another window.' });
      }
      const key = token && token === seat?.token ? token : randomUUID();
      seat = {
        token: key,
        socket: socket.id,
        input: idleInput(),
        inputAt: -Infinity,
        requests: [],
        expires: 0
      };
      reply({ token: key });
    });
    socket.on('input', (value) => {
      const now = performance.now();
      if (!ownsSeat() || now - seat.inputAt < 1000 / 45) return;
      seat.input = readInput(value);
      seat.inputAt = now;
    });
    socket.on('action', (action) => {
      if (
        !ownsSeat() ||
        game.phase !== 'running' ||
        !ACTIONS.has(action) ||
        seat.requests.length >= 2
      )
        return;
      seat.requests.push({ action, expires: performance.now() + 240 });
    });
    socket.on('command', (command) => {
      if (!ownsSeat()) return;
      game.command(command);
      seat.requests.length = 0;
    });
    socket.on('disconnect', () => {
      displayProgress.delete(socket.id);
      if (!ownsSeat()) return;
      seat.socket = null;
      seat.requests.length = 0;
      seat.expires = performance.now() + 15000;
      game.command('pause');
    });
  });
}
