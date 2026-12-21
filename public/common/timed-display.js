import { PRESENTATION_DELAY_MS, ServerClock, SnapshotBuffer } from './snapshot-timeline.js';

export function createTimedDisplay(
  socket,
  rig,
  renderHud,
  {
    event = 'snapshot',
    interpolate,
    delay = PRESENTATION_DELAY_MS,
    wall = false,
    maxHold = Infinity
  }
) {
  const timeline = () => new SnapshotBuffer({ delay, frameStep: wall ? 1000 / 60 : 0, maxHold });
  let clock = new ServerClock();
  let buffer = timeline();
  let ready = false;
  let connected = false;
  let stale = false;
  let generation = 0;
  let heartbeat;
  let previousTime = -Infinity;
  let previousEpoch = -1;
  let limit = Infinity;
  let limitStamp = -Infinity;
  let lastReport = -Infinity;

  function ping() {
    const stamp = generation;
    const sent = performance.now();
    socket.timeout(2000).emit('clock', (error, serverTime) => {
      if (!error && stamp === generation) clock.observe(sent, performance.now(), serverTime);
    });
  }

  socket.on('connect', () => {
    generation += 1;
    clock = new ServerClock();
    buffer = timeline();
    limit = Infinity;
    limitStamp = -Infinity;
    lastReport = -Infinity;
    previousTime = -Infinity;
    previousEpoch = -1;
    connected = true;
    stale = false;
    renderHud(null, 'Synchronizing with the server…');
    ping();
    heartbeat = setInterval(ping, 1000);
  });
  socket.on('disconnect', () => {
    generation += 1;
    connected = false;
    clearInterval(heartbeat);
    renderHud(null, 'Connection lost. Rejoining…');
  });
  socket.on('connect_error', () => renderHud(null, 'Waiting for the server…'));
  socket.on(event, (frame) => {
    if (!connected) return;
    if (wall && Array.isArray(frame?.history)) {
      const { history, wallLimits, ...latest } = frame;
      if (latest.time > limitStamp) {
        limitStamp = latest.time;
        const peerLimit = wallLimits?.find(({ id }) => id !== socket.id)?.limit;
        limit = Number.isFinite(peerLimit) ? peerLimit : Infinity;
      }
      for (const snapshot of history.slice(-2)) buffer.push(snapshot);
      buffer.push(latest);
    } else {
      buffer.push(frame);
    }
  });
  if (wall) {
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && connected) socket.emit('wall-hidden');
    });
  }

  let pendingFrame;
  let frameServerTime;
  return {
    ready() {
      ready = true;
      return JSON.stringify(rig);
    },
    takeFrame() {
      if (!ready || !connected) return '';
      const serverTime = clock.read(performance.now());
      const bracket = buffer.bracket(serverTime, limit);
      if (!bracket) return '';
      if (bracket.target - bracket.time > 300 && !stale) {
        renderHud(null, 'Waiting for fresh game state…');
        stale = true;
      }
      if (bracket.time === previousTime && bracket.left.epoch === previousEpoch) return '';
      previousTime = bracket.time;
      previousEpoch = bracket.left.epoch;
      pendingFrame = interpolate(bracket);
      frameServerTime = serverTime;
      return JSON.stringify(pendingFrame);
    },
    didPresent(projection = '') {
      if (!pendingFrame) return;
      const now = performance.now();
      if (wall && !document.hidden && now - lastReport >= 30) {
        lastReport = now;
        socket.volatile.emit('wall-presented', pendingFrame.presentationTime, pendingFrame.epoch);
      }
      stale = pendingFrame.target - pendingFrame.presentationTime > 300;
      renderHud(
        pendingFrame,
        stale ? 'Waiting for fresh game state…' : '',
        projection,
        frameServerTime
      );
      pendingFrame = undefined;
    }
  };
}
