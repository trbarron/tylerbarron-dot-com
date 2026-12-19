// One third of the way along each directed edge of a regular tetrahedron.
// Every edge of the resulting solid has length sqrt(8)/3.
export type Vector = [number, number, number];
const tips: Vector[] = [
  [1, 1, 1],
  [1, -1, -1],
  [-1, 1, -1],
  [-1, -1, 1],
];
export const vertices = tips.flatMap((a) =>
  tips.filter((b) => b !== a).map((b): Vector => [(2 * a[0] + b[0]) / 3, (2 * a[1] + b[1]) / 3, (2 * a[2] + b[2]) / 3]),
);
// Faces 0–3 are triangles. The opposite hexagons have IDs 4–7.
export const normals = [...tips, ...tips.map(([x, y, z]): Vector => [-x, -y, -z])].map(([x, y, z]): Vector => [
  x / Math.sqrt(3),
  y / Math.sqrt(3),
  z / Math.sqrt(3),
]);
export const dot = (a: Vector, b: Vector) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const isCrit = (face: number) => face >= 4;
export const valueOfFace = (face: number) => (face % 4) + 1;
export function topFace(vertical: Vector) {
  let best = 0;
  for (let i = 1; i < normals.length; i++) if (dot(vertical, normals[i]) > dot(vertical, normals[best])) best = i;
  return best;
}

// Unit mass. Tetrahedral symmetry makes the inertia tensor a scalar.
// Subtract the moments of the four removed tips about the original center,
// then divide by the remaining mass. Each tip has 1/27 of the initial mass.
const inertia = (2 / 5 - (4 / 27) * (2 / 45 + 8 / 9)) / (1 - 4 / 27);
const inv = 1 / inertia;

export interface Pose {
  position: Vector;
  rotation: [number, number, number, number];
}

// Start with a uniform rotation. The quaternion maps body space to world space.
function randomQuaternion(random: () => number): Pose['rotation'] {
  const a = random(),
    b = random() * 2 * Math.PI,
    c = random() * 2 * Math.PI;
  return [
    Math.sqrt(1 - a) * Math.cos(b),
    Math.sqrt(1 - a) * Math.sin(b),
    Math.sqrt(a) * Math.cos(c),
    Math.sqrt(a) * Math.sin(c),
  ];
}

// Approximate rigid-body toss on an infinite horizontal plane, with gravity = 1.
// Only the height matters for contact. Friction couples lateral speed and spin.
const stepSize = 0.009;

export function toss(random: () => number = Math.random, dt = stepSize, poses?: Pose[]): number | null {
  const rand = () => 2 * random() - 1;
  let [a, b, c, d] = randomQuaternion(random);
  let h = 5 + random() * 4,
    vx = rand() * 1.6,
    vy = rand() * 1.6,
    vz = 0;
  let wx = rand() * 1.8,
    wy = rand() * 1.8,
    wz = rand() * 1.8;
  let px = 0,
    py = 0;
  // The experiment only needs the face. Record poses for interactive rolls only.
  for (let step = 0; step < 50 / dt; step++) {
    if (poses) {
      poses.push({ position: [px, py, h], rotation: [a, b, c, d] });
      px += vx * dt;
      py += vy * dt;
    }
    vz -= dt;
    h += vz * dt;
    const x = a + ((wx * d + wy * c - wz * b) * dt) / 2,
      y = b + ((wy * d + wz * a - wx * c) * dt) / 2;
    const z = c + ((wz * d + wx * b - wy * a) * dt) / 2,
      w = d - ((wx * a + wy * b + wz * c) * dt) / 2;
    const scale = 1 / Math.sqrt(x * x + y * y + z * z + w * w);
    a = x * scale;
    b = y * scale;
    c = z * scale;
    d = w * scale;
    if (h > Math.sqrt(11) / 3) continue;
    const zx = 2 * (a * c - b * d),
      zy = 2 * (b * c + a * d),
      zz = 1 - 2 * (a * a + b * b);
    let rz = -h,
      p = null;
    for (let i = 0; i < vertices.length; i++) {
      const v = vertices[i],
        height = zx * v[0] + zy * v[1] + zz * v[2];
      if (height < rz) {
        rz = height;
        p = v;
      }
    }
    if (!p) continue;
    h = -rz;
    const rx = (1 - 2 * (b * b + c * c)) * p[0] + 2 * (a * b - c * d) * p[1] + 2 * (a * c + b * d) * p[2];
    const ry = 2 * (a * b + c * d) * p[0] + (1 - 2 * (a * a + c * c)) * p[1] + 2 * (b * c - a * d) * p[2];
    const speed = vz + wx * ry - wy * rx;
    if (speed >= 0) continue;
    // Normal impulse and Coulomb friction at the lowest vertex.
    const impulse = (-(1 + (speed < -0.15 ? 0.35 : 0)) * speed) / (1 + inv * (rx * rx + ry * ry));
    vz += impulse;
    wx += ry * impulse * inv;
    wy -= rx * impulse * inv;
    const tx = vx + wy * rz - wz * ry,
      ty = vy + wz * rx - wx * rz;
    // Friction moves the crit rate more than any other setting. A coefficient of 0.29
    // puts it near 3%, the middle of the range we found across throws and tables.
    const friction = Math.min(
      (0.29 * impulse) / Math.sqrt(tx * tx + ty * ty + 1e-16),
      1 / (1 + inv * (rx * rx + ry * ry + rz * rz)),
    );
    const fx = -tx * friction,
      fy = -ty * friction;
    vx += fx;
    vy += fy;
    wx -= rz * fy * inv;
    wy += rz * fx * inv;
    wz += (rx * fy - ry * fx) * inv;
    if (wx * wx + wy * wy + wz * wz < 0.02 && Math.abs(vz) < 0.09 && vx * vx + vy * vy < 0.03) {
      const vertical: Vector = [zx, zy, zz],
        id = topFace(vertical);
      if (dot(vertical, normals[id]) > 0.9998) {
        poses?.push({ position: [px, py, h], rotation: [a, b, c, d] });
        return id;
      }
    }
  }
  return null; // Unsettled throws are counted and discarded.
}

export function critRate(crits: number, rolls: number) {
  return rolls === 0 ? null : crits / rolls;
}

// Play at nine simulation units per second. Every solver step gets a millisecond.
export const frameMs = (stepSize * 1000) / 9;

export function rollDie(random: () => number = Math.random) {
  const poses: Pose[] = [];
  let face: number | null;
  do {
    poses.length = 0;
    face = toss(random, stepSize, poses);
  } while (face === null);
  return { face, poses };
}
