const LEAD_MS = 75;
const LEASE_MS = 1200;

export function wallLimits(displays, now) {
  const active = [...displays].filter(([, { received }]) => now - received < LEASE_MS);
  if (active.length < 2) return [];
  return active
    .sort(([, a], [, b]) => a.time - b.time)
    .slice(0, 2)
    .map(([id, { time }]) => ({ id, limit: time + LEAD_MS }));
}
