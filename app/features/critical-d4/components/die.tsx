import { useId } from 'react';
import { dot, isCrit, valueOfFace, type Vector } from '../lib/model';
import { depthScale, faces, initialView, type View } from '../lib/replay';

interface DieProps {
  view: View | null;
}

export default function Die({ view }: DieProps) {
  const grid = useId();
  const { right, up, eye, top, scale, x, y, floorX, floorY, floorOpacity } = view ?? initialView;
  const project = (point: Vector) => [dot(point, right) * scale, -dot(point, up) * scale];
  return (
    <svg aria-hidden="true" viewBox="-100 -100 200 200" className="h-full w-full">
      {floorOpacity > 0 && (
        <>
          <defs>
            <pattern
              id={grid}
              x={floorX}
              y={floorY}
              width={scale}
              height={scale * depthScale}
              patternUnits="userSpaceOnUse"
            >
              <circle cx={scale / 2} cy={(scale * depthScale) / 2} r="1.1" fill="#a3a3a3" />
            </pattern>
          </defs>
          <rect x="-100" y="-100" width="200" height="200" fill={`url(#${grid})`} opacity={floorOpacity} />
        </>
      )}
      <g transform={`translate(${x} ${y})`}>
        {faces.map((f) => {
          if (dot(f.normal, eye) < 0.001) return null;
          const [cx, cy] = project(f.center);
          const points = f.corners.map((p) => project(p).join(',')).join(' ');
          return (
            <g key={f.id}>
              <polygon
                points={points}
                fill="white"
                stroke="black"
                strokeWidth={Math.max(1.5, (scale * 3) / 86)}
                strokeLinejoin="round"
              />
              <text
                transform={`matrix(${dot(f.u, right)} ${-dot(f.u, up)} ${-dot(f.v, right)} ${dot(f.v, up)} ${cx} ${cy})`}
                textAnchor="middle"
                y={((isCrit(f.id) ? 24 : 10) * scale) / 86}
                fontWeight={f.id === top ? 800 : 500}
                fontSize={((isCrit(f.id) ? 65 : 32) * scale) / 86}
                fill="black"
              >
                {valueOfFace(f.id)}
              </text>
            </g>
          );
        })}
      </g>
    </svg>
  );
}
