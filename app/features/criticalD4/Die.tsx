import { dot, isCrit, normals, valueOfFace, vertices, type Vector } from './model';

// An orthographic illustration of the same twelve vertices used by the solver.
const cross = ([a, b, c]: Vector, [x, y, z]: Vector): Vector => [b * z - c * y, c * x - a * z, a * y - b * x];
const unit = (v: Vector): Vector => v.map((x) => x / Math.sqrt(dot(v, v))) as Vector;
const mix = (x: Vector, y: Vector, a: number, b: number): Vector => x.map((v, i) => a * v + b * y[i]) as Vector;
const faces = normals.map((normal, id) => {
  const distance = Math.max(...vertices.map((p) => dot(p, normal)));
  const corners = vertices.filter((p) => Math.abs(dot(p, normal) - distance) < 1e-8);
  const center = mix(normal, normal, distance, 0);
  const v = unit(mix(center, corners[0], 1, -1));
  const u = cross(v, normal);
  const angle = (p: Vector) => Math.atan2(dot(v, p), dot(u, p));
  corners.sort((a, b) => angle(a) - angle(b));
  return { id, normal, corners, center, u, v };
});

interface DieProps {
  face: number;
  spin?: number;
}
export default function Die({ face, spin = 0 }: DieProps) {
  const { normal, u, v } = faces[face];
  const yaw = 0.2 + spin * 1.6;
  const tilt = 1.05 + spin;
  const right = mix(u, v, Math.cos(yaw), Math.sin(yaw));
  const back = cross(normal, right);
  const up = mix(normal, back, Math.cos(tilt), Math.sin(tilt));
  const eye = cross(right, up);
  const project = (point: Vector) => [dot(point, right) * 86, -dot(point, up) * 86];
  return (
    <svg aria-hidden="true" viewBox="-100 -100 200 200" className="h-full w-full">
      {faces.map((f) => {
        if (dot(f.normal, eye) < 0.001) return null;
        const [x, y] = project(f.center);
        const [ux, uy] = project(f.u),
          [vx, vy] = project(f.v);
        const top = f.id === face;
        const fill = isCrit(f.id)
          ? top
            ? '#000'
            : dot(f.normal, right) > 0
              ? '#525252'
              : '#262626'
          : top
            ? '#fff'
            : '#d4d4d4';
        const points = f.corners.map((p) => project(p).join(',')).join(' ');
        return (
          <g key={f.id}>
            <polygon points={points} fill={fill} stroke="black" strokeWidth="3" strokeLinejoin="round" />
            <polygon
              points={points}
              fill="none"
              stroke={isCrit(f.id) ? '#fff' : '#000'}
              strokeWidth="1.3"
              transform={`translate(${x} ${y}) scale(0.89) translate(${-x} ${-y})`}
            />
            <text
              transform={`matrix(${ux / 86} ${uy / 86} ${-vx / 86} ${-vy / 86} ${x} ${y})`}
              textAnchor="middle"
              y={isCrit(f.id) ? 24 : 10}
              fontWeight="800"
              fontSize={isCrit(f.id) ? 65 : 32}
              fill={isCrit(f.id) ? 'white' : 'black'}
            >
              {valueOfFace(f.id)}
            </text>
          </g>
        );
      })}
    </svg>
  );
}
