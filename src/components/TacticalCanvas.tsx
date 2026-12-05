import React, { useEffect, useRef, useState } from 'react';
import { EditorBrush, EngineSnapshot, GridPos, Language } from '../types/simulation';
import { SimulationEngine } from '../engine/simulationEngine';
import { hasLineOfSight } from '../engine/grid';
import { ROLE_STATS } from '../engine/units';
import { UI_TEXT } from '../i18n';

interface TacticalCanvasProps {
  engineRef: React.MutableRefObject<SimulationEngine>;
  snapshot: EngineSnapshot;
  language: Language;
  brush: EditorBrush;
  showOverlays: boolean;
  showVisionHover: boolean;
  hoveredUnitId: string | null;
  onHoverUnit: (unitId: string | null) => void;
  onEngineMutated: () => void;
  onReset: () => void;
}

const MARGIN_LEFT = 28;
const MARGIN_TOP = 24;
const MARGIN_PAD = 12;

export const TacticalCanvas: React.FC<TacticalCanvasProps> = ({
  engineRef,
  snapshot,
  language,
  brush,
  showOverlays,
  showVisionHover,
  hoveredUnitId,
  onHoverUnit,
  onEngineMutated,
  onReset,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [hoveredCell, setHoveredCell] = useState<GridPos | null>(null);
  const isPaintingRef = useRef<'LEFT' | 'RIGHT' | null>(null);
  const lastPaintedKeyRef = useRef<string | null>(null);

  // Store latest props in refs for the 60FPS requestAnimationFrame loop
  const propsRef = useRef({ showOverlays, showVisionHover, hoveredUnitId, hoveredCell });
  propsRef.current = { showOverlays, showVisionHover, hoveredUnitId, hoveredCell };

  const layoutRef = useRef({ cellSize: 40, offsetX: MARGIN_LEFT, offsetY: MARGIN_TOP });

  useEffect(() => {
    let rafId = 0;
    let lastTime = performance.now();

    const renderFrame = (now: number) => {
      const dt = (now - lastTime) / 1000;
      lastTime = now;

      const engine = engineRef.current;
      engine.tick(dt);

      const canvas = canvasRef.current;
      const container = containerRef.current;
      if (canvas && container) {
        const rect = container.getBoundingClientRect();
        const dpr = window.devicePixelRatio || 1;
        const targetW = Math.max(320, Math.floor(rect.width));
        const targetH = Math.max(240, Math.floor(rect.height));

        if (canvas.width !== Math.floor(targetW * dpr) || canvas.height !== Math.floor(targetH * dpr)) {
          canvas.width = Math.floor(targetW * dpr);
          canvas.height = Math.floor(targetH * dpr);
          canvas.style.width = `${targetW}px`;
          canvas.style.height = `${targetH}px`;
        }

        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

          const availW = targetW - MARGIN_LEFT - MARGIN_PAD;
          const availH = targetH - MARGIN_TOP - MARGIN_PAD;
          const cellSize = Math.max(
            20,
            Math.floor(Math.min(availW / engine.width, availH / engine.height))
          );
          const gridPixelW = cellSize * engine.width;
          const gridPixelH = cellSize * engine.height;
          const offsetX = Math.floor((targetW - gridPixelW + MARGIN_LEFT - MARGIN_PAD) / 2);
          const offsetY = Math.floor((targetH - gridPixelH + MARGIN_TOP - MARGIN_PAD) / 2);

          layoutRef.current = { cellSize, offsetX, offsetY };

          drawBattlefield(ctx, engine, targetW, targetH, offsetX, offsetY, cellSize, now, propsRef.current);
        }
      }

      rafId = requestAnimationFrame(renderFrame);
    };

    rafId = requestAnimationFrame(renderFrame);
    return () => cancelAnimationFrame(rafId);
  }, [engineRef]);

  const clientToCell = (clientX: number, clientY: number): GridPos | null => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    const { cellSize, offsetX, offsetY } = layoutRef.current;
    const x = Math.floor((clientX - rect.left - offsetX) / cellSize);
    const y = Math.floor((clientY - rect.top - offsetY) / cellSize);
    const engine = engineRef.current;
    if (x < 0 || x >= engine.width || y < 0 || y >= engine.height) return null;
    return { x, y };
  };

  const applyBrushAt = (pos: GridPos, button: 'LEFT' | 'RIGHT', isDrag: boolean) => {
    const key = `${pos.x},${pos.y}:${button}`;
    if (isDrag && lastPaintedKeyRef.current === key) return;
    lastPaintedKeyRef.current = key;

    const engine = engineRef.current;
    let changed = false;
    if (button === 'RIGHT' || brush.kind === 'ERASE') {
      changed = engine.eraseAt(pos);
    } else if (brush.kind === 'TILE') {
      changed = engine.setTile(pos, brush.tile);
    } else if (brush.kind === 'UNIT' && !isDrag) {
      changed = engine.placeUnit(pos, brush.faction, brush.role);
    }
    if (changed) {
      onEngineMutated();
    }
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    const cell = clientToCell(e.clientX, e.clientY);
    if (!cell) return;
    const btn = e.button === 2 ? 'RIGHT' : 'LEFT';
    isPaintingRef.current = btn;
    lastPaintedKeyRef.current = null;
    applyBrushAt(cell, btn, false);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const cell = clientToCell(e.clientX, e.clientY);
    setHoveredCell(cell);

    if (cell) {
      const unitAtCell = engineRef.current.units.find(
        (u) => u.hp > 0 && u.pos.x === cell.x && u.pos.y === cell.y
      );
      onHoverUnit(unitAtCell ? unitAtCell.id : null);
    } else {
      onHoverUnit(null);
    }

    if (isPaintingRef.current && cell) {
      applyBrushAt(cell, isPaintingRef.current, true);
    }
  };

  const handlePointerUp = () => {
    isPaintingRef.current = null;
    lastPaintedKeyRef.current = null;
  };

  const t = UI_TEXT[language];
  const blueAlive = snapshot.units.filter((u) => u.faction === 'BLUE' && u.hp > 0).length;
  const redAlive = snapshot.units.filter((u) => u.faction === 'RED' && u.hp > 0).length;
  const hoveredTileName = hoveredCell
    ? t.tileNames[snapshot.grid[hoveredCell.y]?.[hoveredCell.x] ?? 'EMPTY']
    : '—';

  return (
    <main className="relative flex min-w-0 flex-1 flex-col bg-[#070b14]">
      {/* Canvas Area */}
      <div ref={containerRef} className="relative flex-1 overflow-hidden">
        <canvas
          ref={canvasRef}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerLeave={() => {
            handlePointerUp();
            setHoveredCell(null);
            onHoverUnit(null);
          }}
          onContextMenu={(e) => e.preventDefault()}
          className="block h-full w-full cursor-crosshair touch-none"
        />

        {/* Victory / Defeat Overlay Banner */}
        {(snapshot.status === 'BLUE_WIN' || snapshot.status === 'RED_WIN') && (
          <div className="pointer-events-none absolute inset-x-0 top-6 flex justify-center">
            <div
              className={`pointer-events-auto flex items-center gap-4 rounded-lg border px-5 py-2.5 shadow-2xl backdrop-blur-md ${
                snapshot.status === 'BLUE_WIN'
                  ? 'border-cyan-400/60 bg-cyan-950/90 text-cyan-100'
                  : 'border-rose-500/60 bg-rose-950/90 text-rose-100'
              }`}
            >
              <span className="font-mono text-sm font-bold tracking-wide">
                {snapshot.status === 'BLUE_WIN' ? t.blueVictory : t.redVictory}
              </span>
              <button
                type="button"
                onClick={onReset}
                className="rounded bg-white/15 px-3 py-1 text-xs font-semibold hover:bg-white/25"
              >
                {t.reset}
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Bottom Telemetry Bar */}
      <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-800 bg-slate-950/95 px-3 py-1.5 font-mono text-[11px] text-slate-400">
        <div className="flex items-center gap-3">
          <span>
            {hoveredCell ? `(${hoveredCell.x}, ${hoveredCell.y})` : '(--, --)'}{' '}
            <span className="text-slate-300">{hoveredTileName}</span>
          </span>
          <span className="text-slate-700">|</span>
          <span className="text-cyan-300">BLUE: {blueAlive}</span>
          <span className="text-orange-400">RED: {redAlive}</span>
        </div>

        <div className="flex items-center gap-3">
          {snapshot.objectiveHoldSeconds > 0 && (
            <span className="text-yellow-300">
              ★ {t.captureLabel}: {Math.min(100, Math.round((snapshot.objectiveHoldSeconds / snapshot.objectiveHoldTargetSeconds) * 100))}%
            </span>
          )}
          <span>
            {t.turnLabel}: <strong className="text-slate-200">{snapshot.turn}</strong>
          </span>
          <span>
            {t.timeLabel}: <strong className="text-slate-200">{snapshot.elapsedSeconds.toFixed(1)}s</strong>
          </span>
          {snapshot.isAiThinking && (
            <span className="animate-pulse rounded bg-indigo-500/20 px-2 py-0.5 text-indigo-300">
              {t.thinking}
            </span>
          )}
        </div>
      </footer>
    </main>
  );
};

function drawBattlefield(
  ctx: CanvasRenderingContext2D,
  engine: SimulationEngine,
  canvasW: number,
  canvasH: number,
  offsetX: number,
  offsetY: number,
  cellSize: number,
  nowMs: number,
  opts: {
    showOverlays: boolean;
    showVisionHover: boolean;
    hoveredUnitId: string | null;
    hoveredCell: GridPos | null;
  }
) {
  ctx.clearRect(0, 0, canvasW, canvasH);
  ctx.fillStyle = '#070b14';
  ctx.fillRect(0, 0, canvasW, canvasH);

  const pulse = 0.5 + 0.5 * Math.sin(nowMs * 0.005);

  // Coordinate headers
  ctx.font = '10px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.fillStyle = '#64748b';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  for (let x = 0; x < engine.width; x++) {
    ctx.fillText(String(x), offsetX + x * cellSize + cellSize / 2, offsetY - 11);
  }
  for (let y = 0; y < engine.height; y++) {
    ctx.fillText(String(y), offsetX - 13, offsetY + y * cellSize + cellSize / 2);
  }

  // Draw Tiles
  for (let y = 0; y < engine.height; y++) {
    for (let x = 0; x < engine.width; x++) {
      const px = offsetX + x * cellSize;
      const py = offsetY + y * cellSize;
      const tile = engine.grid[y][x];

      // Base cell background
      ctx.fillStyle = '#0c1322';
      ctx.fillRect(px, py, cellSize, cellSize);

      if (tile === 'WALL') {
        ctx.fillStyle = '#334155';
        ctx.fillRect(px + 1, py + 1, cellSize - 2, cellSize - 2);
        // Subtle diagonal hatch
        ctx.strokeStyle = '#475569';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(px + 3, py + cellSize - 3);
        ctx.lineTo(px + cellSize - 3, py + 3);
        ctx.stroke();
      } else if (tile === 'HALF_COVER') {
        ctx.fillStyle = '#0f2537';
        ctx.fillRect(px + 2, py + 2, cellSize - 4, cellSize - 4);
        ctx.strokeStyle = '#22d3ee';
        ctx.lineWidth = 2;
        ctx.strokeRect(px + 4, py + 4, cellSize - 8, cellSize - 8);
        // Double bar symbol ═
        ctx.beginPath();
        ctx.moveTo(px + 8, py + cellSize / 2 - 2.5);
        ctx.lineTo(px + cellSize - 8, py + cellSize / 2 - 2.5);
        ctx.moveTo(px + 8, py + cellSize / 2 + 2.5);
        ctx.lineTo(px + cellSize - 8, py + cellSize / 2 + 2.5);
        ctx.stroke();
      } else if (tile === 'DIFFICULT') {
        ctx.fillStyle = '#1d1710';
        ctx.fillRect(px + 1, py + 1, cellSize - 2, cellSize - 2);
        ctx.fillStyle = '#b45309';
        const step = cellSize / 3;
        for (let dy = 1; dy <= 2; dy++) {
          for (let dx = 1; dx <= 2; dx++) {
            ctx.beginPath();
            ctx.arc(px + dx * step, py + dy * step, 1.8, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      } else if (tile === 'OBJECTIVE') {
        ctx.fillStyle = `rgba(250, 204, 21, ${0.12 + 0.1 * pulse})`;
        ctx.fillRect(px + 1, py + 1, cellSize - 2, cellSize - 2);
        ctx.strokeStyle = `rgba(250, 204, 21, ${0.55 + 0.35 * pulse})`;
        ctx.lineWidth = 1.5;
        ctx.strokeRect(px + 3, py + 3, cellSize - 6, cellSize - 6);
        drawStar(ctx, px + cellSize / 2, py + cellSize / 2, 5, cellSize * 0.28, cellSize * 0.13);
        ctx.fillStyle = '#facc15';
        ctx.fill();
      }

      // Grid lines
      ctx.strokeStyle = '#172033';
      ctx.lineWidth = 1;
      ctx.strokeRect(px, py, cellSize, cellSize);
    }
  }

  // Hover Cell Cursor
  if (opts.hoveredCell) {
    const hx = offsetX + opts.hoveredCell.x * cellSize;
    const hy = offsetY + opts.hoveredCell.y * cellSize;
    ctx.strokeStyle = 'rgba(34, 211, 238, 0.55)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(hx + 1, hy + 1, cellSize - 2, cellSize - 2);
  }

  const livingUnits = engine.units.filter((u) => u.hp > 0);
  const unitById = new Map(livingUnits.map((u) => [u.id, u]));

  // Tactical Intent Overlays (paths, suppression cones, target reticles)
  if (opts.showOverlays) {
    for (const unit of livingUnits) {
      if (unit.faction !== 'BLUE' && opts.hoveredUnitId !== unit.id) continue;

      const isHighlighted = opts.hoveredUnitId === unit.id;
      const ux = offsetX + (unit.renderPos.x + 0.5) * cellSize;
      const uy = offsetY + (unit.renderPos.y + 0.5) * cellSize;

      // Planned A* path
      if (unit.path.length > 0) {
        ctx.save();
        ctx.strokeStyle = isHighlighted
          ? '#67e8f9'
          : unit.faction === 'BLUE'
            ? 'rgba(34, 211, 238, 0.55)'
            : 'rgba(249, 115, 22, 0.45)';
        ctx.lineWidth = isHighlighted ? 2.5 : 1.75;
        ctx.setLineDash([5, 4]);
        ctx.lineDashOffset = -(nowMs * 0.02);
        ctx.beginPath();
        ctx.moveTo(ux, uy);
        for (const step of unit.path) {
          ctx.lineTo(offsetX + (step.x + 0.5) * cellSize, offsetY + (step.y + 0.5) * cellSize);
        }
        ctx.stroke();

        // Destination dot
        const last = unit.path[unit.path.length - 1];
        const lx = offsetX + (last.x + 0.5) * cellSize;
        const ly = offsetY + (last.y + 0.5) * cellSize;
        ctx.setLineDash([]);
        ctx.fillStyle = isHighlighted ? '#67e8f9' : 'rgba(34, 211, 238, 0.7)';
        ctx.beginPath();
        ctx.arc(lx, ly, 3.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // Suppression or Engage intent lines
      const order = unit.currentOrder;
      if (order?.targetUnit) {
        const target = unitById.get(order.targetUnit);
        if (target) {
          const tx = offsetX + (target.renderPos.x + 0.5) * cellSize;
          const ty = offsetY + (target.renderPos.y + 0.5) * cellSize;

          if (order.action === 'SUPPRESS') {
            ctx.save();
            ctx.strokeStyle = isHighlighted ? 'rgba(251, 191, 36, 0.85)' : 'rgba(251, 191, 36, 0.45)';
            ctx.lineWidth = isHighlighted ? 3 : 2;
            ctx.setLineDash([7, 5]);
            ctx.beginPath();
            ctx.moveTo(ux, uy);
            ctx.lineTo(tx, ty);
            ctx.stroke();
            ctx.restore();
          } else if (order.action === 'ENGAGE') {
            ctx.save();
            ctx.strokeStyle = isHighlighted ? 'rgba(248, 113, 113, 0.85)' : 'rgba(248, 113, 113, 0.4)';
            ctx.lineWidth = 1.5;
            ctx.strokeRect(tx - cellSize * 0.38, ty - cellSize * 0.38, cellSize * 0.76, cellSize * 0.76);
            ctx.restore();
          }
        }
      }
    }
  }

  // Hover LoS & Range Ring
  if (opts.showVisionHover && opts.hoveredUnitId) {
    const hu = unitById.get(opts.hoveredUnitId);
    if (hu) {
      const hux = offsetX + (hu.renderPos.x + 0.5) * cellSize;
      const huy = offsetY + (hu.renderPos.y + 0.5) * cellSize;
      const rangePx = ROLE_STATS[hu.role].range * cellSize;

      ctx.save();
      ctx.strokeStyle = hu.faction === 'BLUE' ? 'rgba(34, 211, 238, 0.25)' : 'rgba(249, 115, 22, 0.25)';
      ctx.fillStyle = hu.faction === 'BLUE' ? 'rgba(34, 211, 238, 0.04)' : 'rgba(249, 115, 22, 0.04)';
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      ctx.arc(hux, huy, rangePx, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // LoS rays to opposing units
      for (const other of livingUnits) {
        if (other.faction === hu.faction) continue;
        const los = hasLineOfSight(engine.grid, hu.pos, other.pos);
        ctx.strokeStyle = los ? 'rgba(52, 211, 153, 0.65)' : 'rgba(100, 116, 139, 0.3)';
        ctx.setLineDash(los ? [] : [3, 4]);
        ctx.beginPath();
        ctx.moveTo(hux, huy);
        ctx.lineTo(
          offsetX + (other.renderPos.x + 0.5) * cellSize,
          offsetY + (other.renderPos.y + 0.5) * cellSize
        );
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  // Combat Tracers & Rings
  for (const eff of engine.effects) {
    const alpha = Math.max(0, eff.ttl / eff.maxTtl);
    if (eff.kind === 'TRACER' && eff.to) {
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = eff.color;
      ctx.lineWidth = eff.isSuppression ? 2.8 : 2;
      ctx.beginPath();
      ctx.moveTo(offsetX + (eff.from.x + 0.5) * cellSize, offsetY + (eff.from.y + 0.5) * cellSize);
      ctx.lineTo(offsetX + (eff.to.x + 0.5) * cellSize, offsetY + (eff.to.y + 0.5) * cellSize);
      ctx.stroke();
      ctx.restore();
    } else if (eff.kind === 'RING') {
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = eff.color;
      ctx.lineWidth = 2;
      const r = cellSize * (0.25 + (1 - alpha) * 0.45);
      ctx.beginPath();
      ctx.arc(offsetX + (eff.from.x + 0.5) * cellSize, offsetY + (eff.from.y + 0.5) * cellSize, r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  }

  // Draw Unit Tokens
  for (const unit of livingUnits) {
    const cx = offsetX + (unit.renderPos.x + 0.5) * cellSize;
    const cy = offsetY + (unit.renderPos.y + 0.5) * cellSize;
    const r = cellSize * 0.33;
    const isHovered = opts.hoveredUnitId === unit.id;

    // Selection highlight ring
    if (isHovered) {
      ctx.save();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(cx, cy, r + 5, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Suppression halo
    if (unit.suppression > 0.35) {
      ctx.save();
      ctx.strokeStyle = `rgba(251, 191, 36, ${0.5 + 0.4 * pulse})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(cx, cy, r + 3, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Token geometry
    const fill = unit.faction === 'BLUE' ? '#0891b2' : '#ea580c';
    const stroke = unit.faction === 'BLUE' ? '#67e8f9' : '#fdba74';
    ctx.fillStyle = fill;
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 2;

    if (unit.faction === 'RED') {
      drawDiamond(ctx, cx, cy, r * 1.05);
      ctx.fill();
      ctx.stroke();
    } else if (unit.role === 'SNIPER') {
      drawPolygon(ctx, cx, cy, r * 1.1, 3, -Math.PI / 2);
      ctx.fill();
      ctx.stroke();
    } else if (unit.role === 'HEAVY') {
      drawPolygon(ctx, cx, cy, r * 1.05, 6, 0);
      ctx.fill();
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    // Facing notch
    ctx.strokeStyle = '#f8fafc';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(unit.facing) * (r * 0.65), cy + Math.sin(unit.facing) * (r * 0.65));
    ctx.lineTo(cx + Math.cos(unit.facing) * (r * 1.15), cy + Math.sin(unit.facing) * (r * 1.15));
    ctx.stroke();

    // Unit ID inside token
    ctx.fillStyle = '#ffffff';
    ctx.font = `bold ${Math.max(9, Math.floor(cellSize * 0.25))}px ui-monospace, monospace`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(unit.id, cx, cy + 0.5);

    // HP bar above token
    const barW = cellSize * 0.72;
    const barH = 4;
    const bx = cx - barW / 2;
    const by = cy - r - 8;
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(bx, by, barW, barH);
    const hpRatio = Math.max(0, unit.hp / unit.maxHp);
    ctx.fillStyle = hpRatio > 0.5 ? '#22c55e' : hpRatio > 0.25 ? '#eab308' : '#ef4444';
    ctx.fillRect(bx, by, barW * hpRatio, barH);

    // Cover shield badge
    if (unit.inCover) {
      ctx.fillStyle = '#38bdf8';
      ctx.beginPath();
      ctx.arc(cx + r * 0.9, cy - r * 0.8, 3.2, 0, Math.PI * 2);
      ctx.fill();
    }

    // Enemy alert marker (? / !)
    if (unit.faction === 'RED' && unit.alertState !== 'IDLE') {
      ctx.fillStyle = unit.alertState === 'ENGAGED' ? '#ef4444' : '#facc15';
      ctx.font = 'bold 11px ui-monospace, monospace';
      ctx.fillText(unit.alertState === 'ENGAGED' ? '!' : '?', cx + r + 5, cy - r);
    }

    // Action badge below friendly token
    if (unit.faction === 'BLUE' && unit.currentOrder) {
      const shortTag =
        unit.currentOrder.action === 'HOLD_AND_OVERWATCH'
          ? 'OVERWATCH'
          : unit.currentOrder.action;
      ctx.fillStyle = 'rgba(15, 23, 42, 0.82)';
      ctx.font = 'bold 8px ui-monospace, monospace';
      const tw = ctx.measureText(shortTag).width + 6;
      ctx.fillRect(cx - tw / 2, cy + r + 3, tw, 11);
      ctx.fillStyle = unit.currentOrder.action === 'SUPPRESS' ? '#fbbf24' : '#a5f3fc';
      ctx.fillText(shortTag, cx, cy + r + 8.5);
    }
  }

  // Floating Combat Popups
  for (const eff of engine.effects) {
    if (eff.kind === 'POPUP' && eff.text) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, eff.ttl / eff.maxTtl);
      ctx.fillStyle = eff.color;
      ctx.font = 'bold 11px ui-monospace, monospace';
      ctx.textAlign = 'center';
      ctx.fillText(
        eff.text,
        offsetX + (eff.from.x + 0.5) * cellSize,
        offsetY + (eff.from.y + 0.5) * cellSize
      );
      ctx.restore();
    }
  }
}

function drawPolygon(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  sides: number,
  rotation: number
) {
  ctx.beginPath();
  for (let i = 0; i < sides; i++) {
    const angle = rotation + (i * 2 * Math.PI) / sides;
    const x = cx + Math.cos(angle) * radius;
    const y = cy + Math.sin(angle) * radius;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
}

function drawDiamond(ctx: CanvasRenderingContext2D, cx: number, cy: number, radius: number) {
  ctx.beginPath();
  ctx.moveTo(cx, cy - radius);
  ctx.lineTo(cx + radius, cy);
  ctx.lineTo(cx, cy + radius);
  ctx.lineTo(cx - radius, cy);
  ctx.closePath();
}

function drawStar(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  spikes: number,
  outerRadius: number,
  innerRadius: number
) {
  let rot = (Math.PI / 2) * 3;
  const step = Math.PI / spikes;
  ctx.beginPath();
  ctx.moveTo(cx, cy - outerRadius);
  for (let i = 0; i < spikes; i++) {
    ctx.lineTo(cx + Math.cos(rot) * outerRadius, cy + Math.sin(rot) * outerRadius);
    rot += step;
    ctx.lineTo(cx + Math.cos(rot) * innerRadius, cy + Math.sin(rot) * innerRadius);
    rot += step;
  }
  ctx.closePath();
}
