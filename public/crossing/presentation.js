const mix = (a, b, t) => a + (b - a) * t;
const pose = (a, b, t) => ({
  ...a,
  x: mix(a.x, b.x, t),
  y: mix(a.y ?? 0, b.y ?? 0, t),
  z: mix(a.z, b.z, t)
});

export function interpolateCrossing({ left, right, alpha, time, target }) {
  const metadata = { presentationTime: time, target };
  if (!right || !alpha) return { ...left, ...metadata, renderTick: left.tick };
  return {
    ...left,
    ...metadata,
    gameTick: mix(left.gameTick, right.gameTick, alpha),
    renderTick: mix(left.tick, right.tick, alpha),
    camera: {
      x: mix(left.camera.x, right.camera.x, alpha),
      z: mix(left.camera.z ?? 0, right.camera.z ?? 0, alpha)
    },
    player: pose(left.player, right.player, alpha),
    enemies: left.enemies.map((actor, i) => pose(actor, right.enemies[i], alpha))
  };
}

export function routePrompt(frame, interaction) {
  if (frame.beacon?.available) return `Light the summit beacon · ${interaction}`;
  if (frame.trial?.status === 'active') return `Bellkeeper’s Trial · ${frame.trial.seconds}s`;
  if (frame.trial?.available) return `Begin the Bellkeeper’s Trial · ${interaction}`;
  return '';
}
