// X start/end and Z back/front are the actual edges of each walkable platform.
export const FLOORS = [
  { left: -38.5, right: -5, back: -3.9, front: 4.22, depth: 1.08, color: '#434c49' },
  { left: -5, right: 13.5, back: -3.4, front: 3.9, depth: 0.96, color: '#4f564b' },
  { left: 13.5, right: 32.5, back: -2.34, front: 2.34, depth: 1.4, color: '#43494a' },
  { left: 32.5, right: 50, back: -3.9, front: 4.22, depth: 1.18, color: '#443f4c' },
  { left: 40.85, right: 43.75, back: 4.22, front: 6.65, depth: 0.82, color: '#5d4a54' },
  { left: 38.75, right: 47.75, back: 6.65, front: 10.55, depth: 1.12, color: '#453c50' },
  { left: 50, right: 54.1, back: -2.34, front: 2.34, depth: 1.3, color: '#525867' },
  { left: 55.3, right: 71.5, back: -2.34, front: 2.34, depth: 1.3, color: '#525867' }
];

// Every wall here is drawn from the same dimensions used by the simulation.
export const WALLS = [
  {
    x: -13.3,
    z: -3.94,
    length: 22.4,
    width: 0.8,
    height: 3.02,
    color: '#626a61',
    detail: 'courtyard'
  },
  { x: -24.5, z: -4.2, length: 2.4, width: 2.25, detail: 'tower' },
  { x: -3.1, z: -4.2, length: 2.4, width: 2.25, detail: 'tower' },
  { x: 29.5, z: -2.75, length: 2.4, width: 2.25, detail: 'tower' },
  { x: 34.1, z: -2.75, length: 2.4, width: 2.25, detail: 'tower' },
  { x: 1, z: -2.85, length: 3.15, width: 1.9, detail: 'shrine' },
  { x: 23, z: -2.14, length: 19, width: 0.37, height: 0.68, color: '#68716e' },
  { x: 17.6, z: 2.14, length: 8.1, width: 0.37, height: 0.48, color: '#68716e' },
  { x: 29.1, z: 2.14, length: 6.8, width: 0.37, height: 0.48, color: '#68716e' },
  { x: 41.2, z: -3.9, length: 17.4, width: 0.8, height: 3.4, color: '#574b59' },
  { x: 38.5, z: -1.95, length: 1.35, width: 0.92, height: 1.15, color: '#84706e' },
  { x: 45.9, z: 2.65, length: 1.6, width: 1.15, height: 1.3, color: '#84706e' },
  { x: 40.91, z: 5.32, length: 0.22, width: 2.17, height: 0.52, color: '#746077' },
  { x: 43.69, z: 5.32, length: 0.22, width: 2.17, height: 0.52, color: '#746077' },
  { x: 43.25, z: 10.4, length: 9, width: 0.24, height: 0.58, color: '#746077' },
  { x: 52.05, z: -2.14, length: 4.1, width: 0.38, height: 0.63, color: '#657085' },
  { x: 63.4, z: -2.14, length: 16.2, width: 0.38, height: 0.63, color: '#657085' },
  { x: 60.35, z: 2.14, length: 10.1, width: 0.38, height: 0.46, color: '#657085' }
];
export const LANTERN_TRIAL = { x: 43, z: 8.65, radius: 1.55 };
export const SUMMIT_BEACON = { x: 67.7, z: -1.3, radius: 1.7 };
