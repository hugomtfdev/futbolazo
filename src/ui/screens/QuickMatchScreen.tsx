import { useEffect, useRef, useState } from 'react';
import { Play, RotateCcw, Volume2, VolumeX } from 'lucide-react';
import {
  MatchEngine,
  type MatchHudSnapshot,
} from '@/engine/match/matchEngine';

interface QuickMatchScreenProps {
  onExit: () => void;
}

const INITIAL_HUD: MatchHudSnapshot = {
  homeClub: {
    name: 'Atlético da Serra',
    shortName: 'ATS',
    badgeColor: '#ca8a04',
  },
  awayClub: {
    name: 'União do Cerrado',
    shortName: 'UCE',
    badgeColor: '#b91c1c',
  },
  homeScore: 0,
  awayScore: 0,
  half: 1,
  displayMinute: 0,
  phase: 'kickoff',
  setPiece: null,
  stamina: 100,
  curveSetting: 0,
  ballSpeedKmh: 0,
  muted: false,
  fps: 60,
};

export function QuickMatchScreen({ onExit }: QuickMatchScreenProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<MatchEngine | null>(null);
  const [hud, setHud] = useState<MatchHudSnapshot>(INITIAL_HUD);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const engine = new MatchEngine(canvas, (snapshot) => {
      setHud(snapshot);
    });
    engineRef.current = engine;
    engine.start();

    return () => {
      engine.destroy();
      engineRef.current = null;
    };
  }, []);

  const curvePercent = Math.round(hud.curveSetting * 100);
  const curveLabel =
    Math.abs(curvePercent) < 5
      ? 'Reta'
      : curvePercent > 0
        ? `Dir +${curvePercent}%`
        : `Esq ${curvePercent}%`;

  const minuteFormatted = `${String(hud.displayMinute).padStart(2, '0')}'`;
  const setPieceBadge = hud.setPiece
    ? {
        label:
          hud.setPiece.kind === 'throw_in'
            ? 'LATERAL'
            : hud.setPiece.kind === 'corner'
              ? 'ESCANTEIO'
              : 'TIRO DE META',
        shortName:
          hud.setPiece.team === 'home'
            ? hud.homeClub.shortName
            : hud.awayClub.shortName,
        isHome: hud.setPiece.team === 'home',
      }
    : null;

  return (
    <div className="relative h-screen w-screen overflow-hidden bg-[#9e9990] select-none">
      {/* Canvas HD 60 FPS — 22 atletas */}
      <canvas
        ref={canvasRef}
        className="block h-full w-full cursor-crosshair"
      />

      {/* Topo: Placar TV + Relógio à Esquerda | Controles Discretos à Direita */}
      <div className="pointer-events-none absolute inset-x-0 top-0 flex flex-wrap items-start justify-between gap-2 p-2.5">
        <div className="pointer-events-auto flex items-stretch gap-1.5">
          <div className="flex overflow-hidden rounded border border-black/50 bg-[#141a21]/92 text-white shadow-lg">
            <div className="flex flex-col text-xs font-extrabold tracking-wide">
              <div className="flex items-center">
                <span className="w-7 bg-[#252d36] py-0.5 text-center text-white tabular-nums">
                  {hud.homeScore}
                </span>
                <span
                  className="w-20 px-2 py-0.5 uppercase"
                  style={{ backgroundColor: hud.homeClub.badgeColor }}
                >
                  {hud.homeClub.shortName}
                </span>
              </div>
              <div className="flex items-center border-t border-black/40">
                <span className="w-7 bg-[#252d36] py-0.5 text-center text-white tabular-nums">
                  {hud.awayScore}
                </span>
                <span
                  className="w-20 px-2 py-0.5 uppercase"
                  style={{ backgroundColor: hud.awayClub.badgeColor }}
                >
                  {hud.awayClub.shortName}
                </span>
              </div>
            </div>

            <div className="flex min-w-[66px] flex-col items-center justify-center border-l border-white/15 bg-[#1f262e] px-2.5 leading-tight">
              <span className="text-[10px] font-bold text-slate-300">
                {hud.half}º TEMPO
              </span>
              <span className="text-base font-black text-[#4ade80] tabular-nums">
                {minuteFormatted}
              </span>
            </div>
          </div>

          {setPieceBadge ? (
            <div
              className={`flex items-center gap-1.5 rounded border px-2.5 py-1 text-xs font-extrabold shadow-lg ${
                setPieceBadge.isHome
                  ? 'border-[#4ade80]/60 bg-[#142a1b]/92 text-[#4ade80]'
                  : 'border-[#f87171]/60 bg-[#2a1414]/92 text-[#fca5a5]'
              }`}
            >
              <span>{setPieceBadge.label}</span>
              <span className="opacity-60">•</span>
              <span className="text-white">{setPieceBadge.shortName}</span>
            </div>
          ) : (
            <div className="hidden items-center gap-2 rounded border border-black/40 bg-[#141a21]/85 px-2.5 py-1 text-xs font-bold text-slate-200 shadow-lg sm:flex">
              <span className="text-[#facc15]">#9 Centroavante</span>
              <span className="text-slate-400">•</span>
              <span>Série D (11v11)</span>
            </div>
          )}
        </div>

        <div className="pointer-events-auto flex items-center gap-1.5">
          <span className="rounded border border-black/40 bg-[#141a21]/80 px-2 py-1 text-[11px] font-bold text-slate-200 tabular-nums shadow">
            {hud.fps} FPS
          </span>

          <button
            type="button"
            onClick={() => engineRef.current?.restartMatch()}
            title="Reiniciar partida"
            className="nss-btn flex items-center gap-1 rounded px-2.5 py-1 text-xs font-extrabold text-[#1f2937]"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reiniciar
          </button>

          <button
            type="button"
            onClick={() => engineRef.current?.toggleMute()}
            title={hud.muted ? 'Ativar áudio' : 'Silenciar áudio'}
            className="nss-btn rounded p-1.5 text-[#1f2937]"
          >
            {hud.muted ? (
              <VolumeX className="h-4 w-4 text-[#dc2626]" />
            ) : (
              <Volume2 className="h-4 w-4 text-[#16a34a]" />
            )}
          </button>

          <button
            type="button"
            onClick={onExit}
            className="nss-btn rounded px-3 py-1 text-xs font-extrabold text-[#1f2937]"
          >
            Menu
          </button>
        </div>
      </div>

      {/* Overlay de Intervalo (45') */}
      {hud.phase === 'halftime' && (
        <div className="absolute inset-0 flex items-center justify-center bg-black/45 p-4 backdrop-blur-[1px]">
          <div className="w-full max-w-sm overflow-hidden rounded-lg border border-white/25 bg-[#141a21]/95 text-center text-white shadow-2xl">
            <div className="bg-[#232b34] px-4 py-2 text-xs font-black tracking-widest text-[#facc15] uppercase">
              Intervalo • Fim do 1º Tempo (45&apos;)
            </div>
            <div className="space-y-4 p-5">
              <div className="flex items-center justify-center gap-4 text-lg font-black">
                <span className="text-[#fde047]">{hud.homeClub.shortName}</span>
                <span className="rounded bg-black/50 px-3 py-1 text-2xl tabular-nums">
                  {hud.homeScore} - {hud.awayScore}
                </span>
                <span className="text-[#f87171]">{hud.awayClub.shortName}</span>
              </div>
              <p className="text-xs text-slate-300">
                Stamina parcialmente recuperada para a etapa final.
              </p>
              <button
                type="button"
                onClick={() => engineRef.current?.continueSecondHalf()}
                className="nss-btn nss-btn-active mx-auto flex items-center justify-center gap-2 rounded px-5 py-2 text-sm font-black text-[#0f2910]"
              >
                <Play className="h-4 w-4 fill-current" />
                Iniciar 2º Tempo (Espaço)
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Overlay de Fim de Jogo (90') */}
      {hud.phase === 'fulltime' && (
        <div className="absolute inset-0 flex items-center justify-center bg-black/50 p-4 backdrop-blur-[1px]">
          <div className="w-full max-w-sm overflow-hidden rounded-lg border border-white/25 bg-[#141a21]/95 text-center text-white shadow-2xl">
            <div className="bg-[#232b34] px-4 py-2 text-xs font-black tracking-widest text-[#4ade80] uppercase">
              Fim de Jogo • 90&apos;
            </div>
            <div className="space-y-4 p-5">
              <div className="space-y-1">
                <p className="text-xs font-semibold text-slate-300">
                  {hud.homeClub.name} vs {hud.awayClub.name}
                </p>
                <div className="flex items-center justify-center gap-4 text-lg font-black">
                  <span className="text-[#fde047]">{hud.homeClub.shortName}</span>
                  <span className="rounded bg-black/50 px-3 py-1 text-2xl tabular-nums">
                    {hud.homeScore} - {hud.awayScore}
                  </span>
                  <span className="text-[#f87171]">{hud.awayClub.shortName}</span>
                </div>
              </div>
              <div className="flex items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={() => engineRef.current?.restartMatch()}
                  className="nss-btn nss-btn-active flex items-center gap-1.5 rounded px-4 py-2 text-xs font-black text-[#0f2910]"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Jogar Novamente
                </button>
                <button
                  type="button"
                  onClick={onExit}
                  className="nss-btn rounded px-4 py-2 text-xs font-extrabold text-[#1f2937]"
                >
                  Voltar ao Menu
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Rodapé: Controle de Efeito/Curva + Guia Discreto */}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 flex flex-wrap items-end justify-between gap-2 p-3">
        <div className="pointer-events-auto nss-silver-bar flex items-center gap-3 rounded-md px-3 py-2 text-[#1f2937] shadow-lg">
          <button
            type="button"
            onClick={() => engineRef.current?.resetCurve()}
            title="Clique ou pressione C para zerar a curva"
            className="relative flex h-9 w-9 cursor-pointer items-center justify-center rounded-full border border-[#475569] bg-gradient-to-br from-white via-slate-100 to-slate-300 shadow-inner"
          >
            <span className="h-3.5 w-3.5 rounded-full border border-slate-400/70" />
            <span
              className="absolute h-2.5 w-2.5 rounded-full border border-white bg-[#dc2626] shadow transition-transform duration-75"
              style={{
                transform: `translate(${-hud.curveSetting * 10}px, 0px)`,
              }}
            />
          </button>

          <div className="w-28">
            <div className="flex items-center justify-between text-[11px] font-extrabold">
              <span>EFEITO</span>
              <span className="text-[#15803d]">{curveLabel}</span>
            </div>
            <div className="mt-1 flex items-center gap-1">
              <button
                type="button"
                onClick={() => engineRef.current?.adjustCurve(-0.2)}
                className="nss-dark-bar cursor-pointer rounded px-1.5 py-0.5 text-[10px] font-bold text-white"
              >
                Q
              </button>
              <div className="relative h-2 flex-1 overflow-hidden rounded-sm border border-[#475569] bg-[#334155]">
                <div className="absolute top-0 bottom-0 left-1/2 w-px bg-white/60" />
                <div
                  className="nss-green-fill absolute top-0 bottom-0"
                  style={
                    hud.curveSetting >= 0
                      ? { left: '50%', width: `${hud.curveSetting * 50}%` }
                      : {
                          right: '50%',
                          width: `${Math.abs(hud.curveSetting) * 50}%`,
                        }
                  }
                />
              </div>
              <button
                type="button"
                onClick={() => engineRef.current?.adjustCurve(0.2)}
                className="nss-dark-bar cursor-pointer rounded px-1.5 py-0.5 text-[10px] font-bold text-white"
              >
                E
              </button>
            </div>
          </div>

          <div className="h-7 w-px bg-[#94a3b8]" />

          <div className="min-w-[54px] text-right leading-tight">
            <p className="text-[10px] font-bold text-[#475569]">BOLA</p>
            <p className="text-xs font-black text-[#111827] tabular-nums">
              {hud.ballSpeedKmh} km/h
            </p>
          </div>
        </div>

        <div className="hidden rounded border border-black/40 bg-[#141a21]/82 px-3 py-1.5 text-xs font-semibold text-slate-200 shadow-lg md:block">
          <span className="font-extrabold text-white">WASD</span> Mover ·{' '}
          <span className="font-extrabold text-white">Shift</span> Sprint ·{' '}
          <span className="font-extrabold text-[#4ade80]">Espaço / Esq.</span> Pedir Passe ou Chute ·{' '}
          <span className="font-extrabold text-[#38bdf8]">Botão Dir.</span> Passe / Bote ·{' '}
          <span className="font-extrabold text-[#facc15]">Q / E / Scroll</span> Curva
        </div>
      </div>
    </div>
  );
}
