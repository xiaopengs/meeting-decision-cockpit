import React, { useCallback, useEffect, useRef, useState } from 'react';
import { MAP_BRANCHES, MAP_LEAVES, MAP_ROOT, type MapLeaf } from './data';
import { Icon } from './icons';
import { PanelEmpty } from './PanelEmpty';

interface MapPanelProps {
  active: boolean;
  /** 未加载演示数据时显示空态占位 */
  empty?: boolean;
  onToast: (msg: string) => void;
}

type Selection = { kind: 'root' } | { kind: 'branch'; id: string } | { kind: 'leaf'; id: string };

const curve = (x1: number, y1: number, x2: number, y2: number) => {
  const dx = Math.max(24, (x2 - x1) * 0.45);
  return (
    `M${x1.toFixed(1)} ${y1.toFixed(1)}` +
    ` C${(x1 + dx).toFixed(1)} ${y1.toFixed(1)}, ${(x2 - dx).toFixed(1)} ${y2.toFixed(1)}, ${x2.toFixed(1)} ${y2.toFixed(1)}`
  );
};

const initialLocked = (): Record<string, boolean> =>
  MAP_LEAVES.reduce<Record<string, boolean>>((acc, leaf) => {
    acc[leaf.id] = leaf.locked;
    return acc;
  }, {});

export const MapPanel: React.FC<MapPanelProps> = ({ active, empty, onToast }) => {
  const canvasRef = useRef<HTMLDivElement>(null);
  const [sel, setSel] = useState<Selection>({ kind: 'root' });
  const [locked, setLocked] = useState<Record<string, boolean>>(initialLocked);
  const [path, setPath] = useState('');

  const draw = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const box = canvas.getBoundingClientRect();
    if (box.width < 10) return;
    const root = canvas.querySelector<HTMLElement>('#nRoot');
    if (!root) return;
    const rootR = root.getBoundingClientRect();
    let d = '';
    canvas.querySelectorAll<HTMLElement>('.branch').forEach((br) => {
      const r = br.getBoundingClientRect();
      d +=
        curve(
          rootR.right - box.left + 3,
          rootR.top + rootR.height / 2 - box.top,
          r.left - box.left - 3,
          r.top + r.height / 2 - box.top
        ) + ' ';
      canvas.querySelectorAll<HTMLElement>(`.leaf[data-parent="${br.dataset.id}"]`).forEach((lf) => {
        const l = lf.getBoundingClientRect();
        d +=
          curve(
            r.right - box.left + 3,
            r.top + r.height / 2 - box.top,
            l.left - box.left - 3,
            l.top + l.height / 2 - box.top
          ) + ' ';
      });
    });
    setPath(d.trim());
  }, []);

  useEffect(() => {
    if (!active) return;
    let raf1 = 0;
    let raf2 = 0;
    raf1 = requestAnimationFrame(() => {
      raf2 = requestAnimationFrame(draw);
    });
    const onResize = () => draw();
    window.addEventListener('resize', onResize);
    return () => {
      cancelAnimationFrame(raf1);
      cancelAnimationFrame(raf2);
      window.removeEventListener('resize', onResize);
    };
  }, [active, locked, draw]);

  useEffect(() => {
    if (!active) return;
    if (!document.fonts || !document.fonts.ready) return;
    let cancelled = false;
    document.fonts.ready.then(() => {
      if (!cancelled) draw();
    });
    return () => {
      cancelled = true;
    };
  }, [active, draw]);

  const selLeaf: MapLeaf | undefined = sel.kind === 'leaf' ? MAP_LEAVES.find((l) => l.id === sel.id) : undefined;
  const selBranch = sel.kind === 'branch' ? MAP_BRANCHES.find((b) => b.id === sel.id) : undefined;

  const noteTitle =
    sel.kind === 'root' ? MAP_ROOT.title : selLeaf ? selLeaf.title : selBranch ? selBranch.title : '';
  const noteText =
    sel.kind === 'root' ? MAP_ROOT.text : selLeaf ? selLeaf.text : selBranch ? selBranch.text : '';
  const lockable = !!selLeaf && selLeaf.lockable;
  const lockedNow = !!selLeaf && !!locked[selLeaf.id];

  const toggleLock = () => {
    if (!selLeaf || !selLeaf.lockable) return;
    const next = !locked[selLeaf.id];
    setLocked((prev) => ({ ...prev, [selLeaf.id]: next }));
    onToast(next ? '已锁定为共识，自动写入会议纪要' : '已取消锁定');
  };

  if (empty) {
    return (
      <div className={`panel${active ? ' is-active' : ''}`} data-panel="map" role="tabpanel">
        <PanelEmpty icon="nodes" />
      </div>
    );
  }

  return (
    <div className={`panel${active ? ' is-active' : ''}`} data-panel="map" role="tabpanel">
      <div className="mapCard">
        <div className="mapHead">
          <div>
            <h2>共识脑图</h2>
            <p>自动合并发言要点 · 点击节点查看出处，锁定为双方共识</p>
          </div>
          <div className="mapNote" id="mapNote" aria-live="polite">
            <div className="noteRow">
              <b id="mapNoteTitle">{noteTitle}</b>
              <button
                className={`mini${lockedNow ? ' is-ok' : ''}`}
                id="mapLockBtn"
                type="button"
                hidden={!lockable}
                onClick={toggleLock}
              >
                <Icon name="lock" />
                <span>{lockedNow ? '已锁定 · 取消' : '锁定为共识'}</span>
              </button>
            </div>
            <p id="mapNoteText">{noteText}</p>
          </div>
        </div>

        <div className="mapCanvas" id="mapCanvas" ref={canvasRef}>
          <button
            className={`node root${sel.kind === 'root' ? ' is-sel' : ''}`}
            id="nRoot"
            type="button"
            onClick={() => setSel({ kind: 'root' })}
          >
            <span className="node-k">终审议题</span>
            <b>{MAP_ROOT.title}</b>
            <small>{MAP_ROOT.meta}</small>
          </button>

          <div className="mapGroups">
            {MAP_BRANCHES.map((branch) => (
              <div className="mapGroup" key={branch.id}>
                <button
                  className={`node branch ${branch.tone}${sel.kind === 'branch' && sel.id === branch.id ? ' is-sel' : ''}`}
                  type="button"
                  data-id={branch.id}
                  onClick={() => setSel({ kind: 'branch', id: branch.id })}
                >
                  <b>{branch.title}</b>
                  <small>{branch.meta}</small>
                </button>
                <div className="leafs">
                  {MAP_LEAVES.filter((leaf) => leaf.parent === branch.id).map((leaf) => (
                    <button
                      key={leaf.id}
                      className={`node leaf${locked[leaf.id] ? ' is-locked' : ''}${
                        sel.kind === 'leaf' && sel.id === leaf.id ? ' is-sel' : ''
                      }`}
                      type="button"
                      data-parent={leaf.parent}
                      onClick={() => setSel({ kind: 'leaf', id: leaf.id })}
                    >
                      <span>{leaf.title}</span>
                      <small>{leaf.time}</small>
                      <i className="leaf-lock">
                        <svg className="ic">
                          <use href="#i-lock" />
                        </svg>
                      </i>
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>

          <svg className="mapLines" id="mapLines" aria-hidden="true">
            <path d={path} fill="none" stroke="#cdd3d8" strokeWidth="1.5" strokeLinecap="round" />
          </svg>
        </div>
      </div>
    </div>
  );
};
