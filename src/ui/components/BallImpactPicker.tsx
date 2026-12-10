import { useRef } from 'react';
import { RotateCcw } from 'lucide-react';
import { type BallImpactPoint } from '@/engine/match/player';

interface BallImpactPickerProps {
  impact: BallImpactPoint;
  kind: 'free_kick' | 'penalty';
  onChange: (impact: BallImpactPoint) => void;
  onReset: () => void;
}

function clampCircle(x: number, y: number): BallImpactPoint {
  const r = Math.hypot(x, y);
  if (r > 0.92) {
    return { x: (x / r) * 0.92, y: (y / r) * 0.92 };
  }
  return { x, y };
}

export function BallImpactPicker({
  impact,
  kind,
  onChange,
  onReset,
}: BallImpactPickerProps) {
  const ballRef = useRef<HTMLDivElement | null>(null);
  const draggingRef = useRef(false);

  const updateFromClient = (clientX: number, clientY: number) => {
    const el = ballRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const nx = ((clientX - rect.left) / rect.width) * 2 - 1;
    const ny = ((clientY - rect.top) / rect.height) * 2 - 1;
    onChange(clampCircle(nx, ny));
  };

  const heightLabel =
    impact.y >= 0.45
      ? 'Alta (Cavada)'
      : impact.y >= 0.15
        ? 'Média-Alta'
        : impact.y <= -0.35
          ? 'Rasteira'
          : 'Média Seca';

  const curveLabel =
    impact.x <= -0.18
      ? `Curva Dir. ${Math.round(Math.abs(impact.x) * 100)}%`
      : impact.x >= 0.18
        ? `Curva Esq. ${Math.round(Math.abs(impact.x) * 100)}%`
        : 'Reta';

  const dotLeftPct = 50 + impact.x * 42;
  const dotTopPct = 50 + impact.y * 42;

  return (
    <div
      onMouseDown={(e) => e.stopPropagation()}
      onMouseUp={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
      className="pointer-events-auto flex flex-col items-center gap-2 rounded-lg border border-white/25 bg-[#0f172a]/92 px-3.5 py-3 text-white shadow-2xl backdrop-blur-sm select-none"
    >
      <div className="flex w-full items-center justify-between gap-3">
        <span className="text-[11px] font-black tracking-wider text-[#facc15] uppercase">
          {kind === 'penalty' ? 'Pênalti · Ponto na Bola' : 'Falta · Ponto na Bola'}
        </span>
        <button
          type="button"
          onClick={onReset}
          title="Centralizar ponto de impacto"
          className="flex cursor-pointer items-center gap-1 rounded border border-white/20 bg-white/10 px-1.5 py-0.5 text-[10px] font-bold text-slate-200 hover:bg-white/20"
        >
          <RotateCcw className="h-3 w-3" />
          Centro
        </button>
      </div>

      {/* Bola 2D ampliada clicável e arrastável */}
      <div className="relative flex items-center justify-center py-1">
        <span className="pointer-events-none absolute -top-2 text-[9px] font-extrabold tracking-wider text-sky-300 uppercase">
          Rasteira
        </span>
        <span className="pointer-events-none absolute -bottom-2 text-[9px] font-extrabold tracking-wider text-amber-300 uppercase">
          Alta
        </span>

        <div
          ref={ballRef}
          onPointerDown={(e) => {
            e.stopPropagation();
            draggingRef.current = true;
            e.currentTarget.setPointerCapture(e.pointerId);
            updateFromClient(e.clientX, e.clientY);
          }}
          onPointerMove={(e) => {
            if (!draggingRef.current) return;
            e.stopPropagation();
            updateFromClient(e.clientX, e.clientY);
          }}
          onPointerUp={(e) => {
            draggingRef.current = false;
            if (e.currentTarget.hasPointerCapture(e.pointerId)) {
              e.currentTarget.releasePointerCapture(e.pointerId);
            }
          }}
          className="relative h-28 w-28 cursor-crosshair rounded-full border-2 border-slate-300 bg-[radial-gradient(circle_at_35%_30%,#ffffff_0%,#e2e8f0_58%,#94a3b8_100%)] shadow-[inset_-6px_-8px_16px_rgba(15,23,42,0.45),0_6px_18px_rgba(0,0,0,0.5)]"
        >
          {/* Gomos / linhas guia sutis */}
          <div className="pointer-events-none absolute inset-x-3 top-1/2 h-px bg-slate-500/35" />
          <div className="pointer-events-none absolute inset-y-3 left-1/2 w-px bg-slate-500/35" />
          <div className="pointer-events-none absolute top-1/2 left-1/2 h-9 w-9 -translate-x-1/2 -translate-y-1/2 rounded-full border border-slate-500/40 bg-slate-700/12" />

          {/* Ponto de impacto clicado (alvo vermelho) */}
          <div
            className="pointer-events-none absolute h-5 w-5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white bg-[#ef4444] shadow-[0_0_10px_rgba(239,68,68,0.9)]"
            style={{ left: `${dotLeftPct}%`, top: `${dotTopPct}%` }}
          >
            <div className="absolute top-1/2 left-1/2 h-1.5 w-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white" />
          </div>
        </div>
      </div>

      <div className="flex items-center gap-2 text-[11px] font-extrabold">
        <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-amber-300">
          {heightLabel}
        </span>
        <span className="rounded bg-emerald-500/20 px-1.5 py-0.5 text-emerald-300">
          {curveLabel}
        </span>
      </div>

      <p className="max-w-[205px] text-center text-[10px] leading-tight text-slate-300">
        <span className="font-bold text-white">1.</span> Clique na bola para altura/curva ·{' '}
        <span className="font-bold text-[#4ade80]">2.</span> Segure Clique Esq. no campo para chutar
      </p>
    </div>
  );
}
