import React, { useMemo, useRef, useState } from 'react';
import { CUBE_LEGEND, CUBE_POINTS, type CubePoint, type WhoId } from './data';
import { Icon } from './icons';

interface CubePanelProps {
  active: boolean;
  onToast: (msg: string) => void;
}

interface Vec3 {
  x: number;
  y: number;
  z: number;
}

interface Projected {
  x: number;
  y: number;
  z: number;
  f: number;
}

const CUBE = 110;
const VERTS: Vec3[] = [
  [-1, -1, -1],
  [1, -1, -1],
  [1, 1, -1],
  [-1, 1, -1],
  [-1, -1, 1],
  [1, -1, 1],
  [1, 1, 1],
  [-1, 1, 1],
].map((a) => ({ x: a[0] * CUBE, y: a[1] * CUBE, z: a[2] * CUBE }));

const EDGES: [number, number][] = [
  [0, 1],
  [1, 2],
  [2, 3],
  [3, 0],
  [4, 5],
  [5, 6],
  [6, 7],
  [7, 4],
  [0, 4],
  [1, 5],
  [2, 6],
  [3, 7],
];

const D2R = Math.PI / 180;
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

const project = (p: Vec3, rx: number, ry: number): Projected => {
  const cx = Math.cos(rx * D2R);
  const sx = Math.sin(rx * D2R);
  const cy = Math.cos(ry * D2R);
  const sy = Math.sin(ry * D2R);
  const x1 = p.x * cy + p.z * sy;
  const z1 = -p.x * sy + p.z * cy;
  const y1 = p.y * cx - z1 * sx;
  const z2 = p.y * sx + z1 * cx;
  const f = 760 / (760 - z2);
  return { x: x1 * f, y: y1 * f, z: z2, f };
};

const DEFAULT_RX = -16;
const DEFAULT_RY = -28;

export const CubePanel: React.FC<CubePanelProps> = ({ active, onToast }) => {
  const [rx, setRx] = useState(DEFAULT_RX);
  const [ry, setRy] = useState(DEFAULT_RY);
  const [selected, setSelected] = useState<WhoId | null>(null);

  const dragRef = useRef<{ x: number; y: number; rx: number; ry: number } | null>(null);
  const downCptRef = useRef<WhoId | null>(null);
  const movedRef = useRef(0);

  const vertices = useMemo(() => VERTS.map((v) => project(v, rx, ry)), [rx, ry]);
  const points = useMemo(
    () =>
      CUBE_POINTS.map((p: CubePoint) => ({ p, q: project(p, rx, ry) })).sort((a, b) => a.q.z - b.q.z),
    [rx, ry]
  );

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    dragRef.current = { x: e.clientX, y: e.clientY, rx, ry };
    const target = e.target as Element;
    const cpt = target.closest ? (target.closest('.cpt') as HTMLElement | null) : null;
    downCptRef.current = (cpt?.dataset.id as WhoId | undefined) ?? null;
    movedRef.current = 0;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
  };

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag) return;
    const dx = e.clientX - drag.x;
    const dy = e.clientY - drag.y;
    movedRef.current = Math.max(movedRef.current, Math.abs(dx) + Math.abs(dy));
    setRy(drag.ry + dx * 0.35);
    setRx(clamp(drag.rx - dy * 0.3, -78, 78));
  };

  const onPointerUp = () => {
    if (dragRef.current && movedRef.current < 5 && downCptRef.current) {
      setSelected(downCptRef.current);
    }
    dragRef.current = null;
    downCptRef.current = null;
  };

  const onPointerCancel = () => {
    dragRef.current = null;
    downCptRef.current = null;
  };

  const reset = () => {
    setRx(DEFAULT_RX);
    setRy(DEFAULT_RY);
    onToast('视角已重置');
  };

  const selectedPoint = selected ? CUBE_POINTS.find((p) => p.id === selected) : undefined;

  return (
    <div className={`panel${active ? ' is-active' : ''}`} data-panel="cube" role="tabpanel">
      <div className="cubeCard">
        <div className="cubeIntro">
          <div>
            <h2>观点人立方</h2>
            <p>把每位发言人的立场、权重与紧迫度放进同一个三维坐标，拖拽旋转查看。</p>
          </div>
          <div className="axisList">
            <span>
              <b>X 轴</b>反对 ←→ 支持
            </span>
            <span>
              <b>Y 轴</b>决策权重 低 → 高
            </span>
            <span>
              <b>Z 轴</b>紧迫程度 缓 → 急
            </span>
          </div>
          <button className="ghost-btn" id="resetCube" type="button" onClick={reset}>
            <Icon name="refresh" />
            重置视角
          </button>
        </div>

        <div
          className="cubeStage"
          id="cubeStage"
          aria-label="可拖拽旋转的观点人立方"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerCancel}
        >
          <svg
            id="cubeSvg"
            viewBox="-270 -180 540 360"
            preserveAspectRatio="xMidYMid meet"
            role="img"
            aria-label="观点人立方：四位发言人的立场、权重与紧迫度分布"
          >
            <g stroke="rgba(255,255,255,.18)" strokeWidth="1.2" fill="none">
              {EDGES.map(([a, b], i) => (
                <line
                  key={i}
                  x1={vertices[a].x.toFixed(1)}
                  y1={vertices[a].y.toFixed(1)}
                  x2={vertices[b].x.toFixed(1)}
                  y2={vertices[b].y.toFixed(1)}
                />
              ))}
            </g>
            {points.map(({ p, q }) => {
              const r = Math.max(4, 6.5 * q.f);
              const on = selected === p.id;
              return (
                <g key={p.id} className={`cpt${on ? ' is-on' : ''}`} data-id={p.id} style={{ cursor: 'pointer' }}>
                  <circle cx={q.x.toFixed(1)} cy={q.y.toFixed(1)} r={(r + 8).toFixed(1)} fill="rgba(255,255,255,.07)" />
                  {on && (
                    <circle
                      cx={q.x.toFixed(1)}
                      cy={q.y.toFixed(1)}
                      r={(r + 4.5).toFixed(1)}
                      fill="none"
                      stroke="#ffffff"
                      strokeWidth="1.4"
                    />
                  )}
                  <circle cx={q.x.toFixed(1)} cy={q.y.toFixed(1)} r={r.toFixed(1)} fill={p.color} />
                  <text x={q.x.toFixed(1)} y={(q.y - r - 10).toFixed(1)} textAnchor="middle">
                    {p.label}
                  </text>
                </g>
              );
            })}
          </svg>
        </div>

        <div className="cubeSide">
          {CUBE_LEGEND.map((leg) => (
            <div className="leg" key={leg.who}>
              <i style={{ background: leg.color }}></i>
              {leg.label}
              <small>{leg.score}</small>
            </div>
          ))}
          <p id="cubeInfo">{selectedPoint ? selectedPoint.info : '点击任意节点，查看该发言人的完整坐标。'}</p>
        </div>
      </div>
    </div>
  );
};
