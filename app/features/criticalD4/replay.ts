import { dot, normals, topFace, vertices, type Pose, type Vector } from './model';

// An orthographic illustration of the same twelve vertices used by the solver.
const cross = ([a, b, c]: Vector, [x, y, z]: Vector): Vector => [b * z - c * y, c * x - a * z, a * y - b * x];
const unit = (v: Vector): Vector => v.map((x) => x / Math.sqrt(dot(v, v))) as Vector;
const mix = (x: Vector, y: Vector, a: number, b: number): Vector => x.map((v, i) => a * v + b * y[i]) as Vector;
export const faces = normals.map((normal, id) => {
  const distance = Math.max(...vertices.map((p) => dot(p, normal)));
  const corners = vertices.filter((p) => Math.abs(dot(p, normal) - distance) < 1e-8);
  const center = mix(normal, normal, distance, 0);
  const v = unit(mix(center, corners[0], 1, -1));
  const u = cross(v, normal);
  const angle = (p: Vector) => Math.atan2(dot(v, p), dot(u, p));
  corners.sort((a, b) => angle(a) - angle(b));
  return { id, normal, corners, center, u, v };
});

// World unit axes in the die's coordinate system (rows of the rotation matrix).
export function axes([a, b, c, d]: Pose['rotation']): [Vector, Vector, Vector] {
  return [
    [1 - 2 * (b * b + c * c), 2 * (a * b - c * d), 2 * (a * c + b * d)],
    [2 * (a * b + c * d), 1 - 2 * (a * a + c * c), 2 * (b * c - a * d)],
    [2 * (a * c - b * d), 2 * (b * c + a * d), 1 - 2 * (a * a + b * b)],
  ];
}

const tilt = 1.05;
export const depthScale = Math.sin(tilt);
const heightScale = Math.cos(tilt);
function camera(right: Vector, back: Vector, vertical: Vector) {
  const up = mix(vertical, back, heightScale, depthScale);
  return { right, up, eye: cross(right, up), top: topFace(vertical) };
}

function readingDirection(face: number) {
  return mix(faces[face].u, faces[face].v, Math.cos(0.2), Math.sin(0.2));
}
const initialRight = readingDirection(3);
const initialTop = faces[3].normal;
export const initialView = {
  ...camera(initialRight, cross(initialTop, initialRight), initialTop),
  scale: 86,
  x: 0,
  y: 0,
  floorX: 0,
  floorY: 0,
  floorOpacity: 0,
};
export type View = typeof initialView;

export function replay(face: number, poses: Pose[]) {
  const landing = poses[poses.length - 1];
  // Choose one viewing direction for the entire throw. The top number ends up
  // readable without turning the die away from its simulated resting pose.
  const [east, north] = axes(landing.rotation);
  const direction = readingDirection(face);
  const yaw = Math.atan2(dot(north, direction), dot(east, direction));
  const cos = Math.cos(yaw),
    sin = Math.sin(yaw);
  // Zoom in as the throw runs out of travel. Remaining path length is monotone
  // even when the die rebounds and changes direction.
  const travel = new Float64Array(poses.length);
  for (let i = poses.length - 2; i >= 0; i--) {
    const [x, y, z] = poses[i].position;
    const [nx, ny, nz] = poses[i + 1].position;
    travel[i] = travel[i + 1] + Math.hypot(nx - x, ny - y, nz - z);
  }

  return (step: number): View => {
    const pose = poses[step];
    const [east, north, vertical] = axes(pose.rotation);
    const right = mix(east, north, cos, sin);
    const back = mix(north, east, cos, -sin);
    const [px, py, h] = pose.position;
    const dx = px - landing.position[0],
      dy = py - landing.position[1];
    const across = dx * cos + dy * sin;
    const depth = dy * cos - dx * sin;
    const scale = 86 / (1 + 0.16 * travel[step]);
    // Pan with most of the trajectory, keeping the full motion relative to
    // the table grid. Leave more of the vertical drop visible than the drift.
    const x = 0.16 * across * scale;
    const y = -(0.08 * depth * depthScale + 0.28 * (h - landing.position[2]) * heightScale) * scale;
    return {
      ...camera(right, back, vertical),
      scale,
      x,
      y,
      floorX: x - across * scale,
      floorY: y + (depth * depthScale + h * heightScale) * scale,
      floorOpacity: Math.min(1, travel[step]),
    };
  };
}
