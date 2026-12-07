import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Flame,
  RotateCcw,
  Target,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import {
  TrainingArenaEngine,
  type ArenaHudSnapshot,
  type TrainingDrill,
} from '@/engine/match/trainingArenaEngine';

interface TrainingArenaScreenProps {
  onExit: () => void;
}

const INITIAL_HUD: ArenaHudSnapshot = {
  goals: 0,
  shots: 0,
  saves: 0,
  streak: 0,
  bestStreak: 0,
  stamina: 100,
  chargeRatio: 0,
  curveSetting: 0,
  ballSpeedKmh: 0,
  drill: 'freeplay',
  muted: false,
};

const DRILL_LABELS: Array<{ id: TrainingDrill; keyNum: string; label: string }> = [
  { id: 'freeplay', keyNum: '1', label: 'Livre' },
  { id: 'freekick', keyNum: '2', label: 'Falta c/ Barreira' },
  { id: 'penalty', keyNum: '3', label: 'Pênalti' },
];

export function TrainingArenaScreen({ onExit }: TrainingArenaScreenProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<TrainingArenaEngine | null>(null);
  const [hud, setHud] = useState<ArenaHudSnapshot>(INITIAL_HUD);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const engine = new TrainingArenaEngine(canvas, (snapshot) => {
      setHud(snapshot);
    });
    engineRef.current = engine;
    engine.start();

    return () => {
      engine.destroy();
      engineRef.current = null;
    };
  }, []);

  const staminaColor =
    hud.stamina > 55
      ? 'bg-emerald-400'
      : hud.stamina > 25
        ? 'bg-amber-400'
        : 'bg-rose-500';

  const curvePercent = Math.round(hud.curveSetting * 100);
  const curveLabel =
    Math.abs(curvePercent) < 5
      ? 'Reta (0%)'
      : curvePercent > 0
        ? `Direita +${curvePercent}%`
        : `Esquerda ${curvePercent}%`;

  return (
    <div className="relative h-screen w-screen overflow-hidden bg-slate-950 select-none">
      {/* Canvas 2D 60 FPS */}
      <canvas
        ref={canvasRef}
        className="block h-full w-full cursor-crosshair"
      />

      {/* Barra Superior */}
      <div className="pointer-events-none absolute inset-x-0 top-0 flex flex-wrap items-start justify-between gap-3 p-4">
        {/* Esquerda: Voltar + Modos de Treino */}
        <div className="pointer-events-auto flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onExit}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700/80 bg-slate-950/80 px-3 py-2 text-xs font-semibold text-slate-200 backdrop-blur transition hover:border-emerald-400/50 hover:text-white"
          >
            <ArrowLeft className="h-4 w-4" />
            Menu
          </button>

          <div className="flex items-center gap-1 rounded-xl border border-slate-700/80 bg-slate-950/80 p-1 backdrop-blur">
            {DRILL_LABELS.map((item) => {
              const active = hud.drill === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => engineRef.current?.setDrill(item.id)}
                  className={`rounded-lg px-2.5 py-1.5 text-xs font-bold transition ${
                    active
                      ? 'bg-emerald-500 text-slate-950 shadow'
                      : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                  }`}
                >
                  <span className="mr-1 opacity-65">[{item.keyNum}]</span>
                  {item.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Centro: Placar de Treino */}
        <div className="pointer-events-auto flex items-center gap-4 rounded-2xl border border-emerald-500/30 bg-slate-950/85 px-5 py-2.5 shadow-xl backdrop-blur">
          <div className="text-center">
            <p className="text-[10px] font-bold tracking-wider text-emerald-400 uppercase">
              Gols
            </p>
            <p className="text-xl font-black text-white tabular-nums">{hud.goals}</p>
          </div>
          <div className="h-7 w-px bg-slate-800" />
          <div className="text-center">
            <p className="text-[10px] font-bold tracking-wider text-slate-400 uppercase">
              Chutes
            </p>
            <p className="text-xl font-black text-slate-200 tabular-nums">{hud.shots}</p>
          </div>
          <div className="h-7 w-px bg-slate-800" />
          <div className="text-center">
            <p className="text-[10px] font-bold tracking-wider text-sky-400 uppercase">
              Defesas
            </p>
            <p className="text-xl font-black text-sky-300 tabular-nums">{hud.saves}</p>
          </div>
          <div className="h-7 w-px bg-slate-800" />
          <div className="flex items-center gap-1.5">
            <Flame
              className={`h-4 w-4 ${
                hud.streak > 0 ? 'text-amber-400' : 'text-slate-600'
              }`}
            />
            <div>
              <p className="text-[10px] font-bold tracking-wider text-amber-300 uppercase">
                Seq. (Rec. {hud.bestStreak})
              </p>
              <p className="text-sm font-black text-white tabular-nums">
                {hud.streak}
              </p>
            </div>
          </div>
          <div className="hidden h-7 w-px bg-slate-800 sm:block" />
          <div className="hidden text-right sm:block">
            <p className="text-[10px] font-bold tracking-wider text-slate-400 uppercase">
              Velocidade
            </p>
            <p className="text-sm font-bold text-emerald-300 tabular-nums">
              {hud.ballSpeedKmh} km/h
            </p>
          </div>
        </div>

        {/* Direita: Reset e Áudio */}
        <div className="pointer-events-auto flex items-center gap-2">
          <button
            type="button"
            onClick={() => engineRef.current?.resetCurrentDrill()}
            title="Resetar jogada (R)"
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700/80 bg-slate-950/80 px-3 py-2 text-xs font-semibold text-slate-200 backdrop-blur transition hover:border-amber-400/50 hover:text-white"
          >
            <RotateCcw className="h-4 w-4" />
            Reset [R]
          </button>
          <button
            type="button"
            onClick={() => engineRef.current?.toggleMute()}
            title={hud.muted ? 'Ativar som' : 'Silenciar som'}
            className="rounded-xl border border-slate-700/80 bg-slate-950/80 p-2 text-slate-200 backdrop-blur transition hover:border-emerald-400/50 hover:text-white"
          >
            {hud.muted ? (
              <VolumeX className="h-4 w-4 text-rose-400" />
            ) : (
              <Volume2 className="h-4 w-4 text-emerald-400" />
            )}
          </button>
        </div>
      </div>

      {/* HUD Inferior */}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 flex flex-wrap items-end justify-between gap-4 p-4">
        {/* Inferior Esquerdo: Stamina + Controle Visual de Efeito/Curva */}
        <div className="pointer-events-auto flex items-center gap-4 rounded-2xl border border-slate-700/80 bg-slate-950/85 p-3.5 shadow-xl backdrop-blur">
          {/* Medidor visual da bola (ponto de impacto de curva) */}
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => engineRef.current?.resetCurve()}
              title="Clique ou pressione C para zerar a curva"
              className="relative flex h-12 w-12 items-center justify-center rounded-full border-2 border-slate-300 bg-slate-100 shadow-inner"
            >
              <div className="h-5 w-5 rounded-full border border-slate-400/70" />
              {/* Ponto vermelho de impacto */}
              <span
                className="absolute h-3 w-3 rounded-full bg-rose-500 ring-2 ring-white transition-transform duration-75"
                style={{
                  transform: `translate(${-hud.curveSetting * 14}px, 0px)`,
                }}
              />
            </button>
            <div className="w-32">
              <div className="flex items-center justify-between text-[10px] font-bold tracking-wider text-amber-300 uppercase">
                <span className="inline-flex items-center gap-1">
                  <Target className="h-3 w-3" /> Efeito
                </span>
                <span>{curveLabel}</span>
              </div>
              <div className="mt-1.5 flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => engineRef.current?.adjustCurve(-0.2)}
                  className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] font-bold text-slate-200 hover:bg-slate-700"
                >
                  Q
                </button>
                <div className="relative h-2 flex-1 overflow-hidden rounded-full bg-slate-800">
                  <div className="absolute top-0 bottom-0 left-1/2 w-px bg-slate-500" />
                  <div
                    className="absolute top-0 bottom-0 rounded-full bg-amber-400 transition-all duration-75"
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
                  className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] font-bold text-slate-200 hover:bg-slate-700"
                >
                  E
                </button>
              </div>
            </div>
          </div>

          <div className="h-10 w-px bg-slate-800" />

          {/* Barra de Stamina */}
          <div className="w-36">
            <div className="flex items-center justify-between text-[10px] font-bold tracking-wider text-slate-300 uppercase">
              <span className="inline-flex items-center gap-1">
                <Zap className="h-3 w-3 text-emerald-400" /> Stamina
              </span>
              <span className="tabular-nums">{hud.stamina}%</span>
            </div>
            <div className="mt-1.5 h-2.5 w-full overflow-hidden rounded-full bg-slate-800">
              <div
                className={`h-full rounded-full transition-all duration-75 ${staminaColor}`}
                style={{ width: `${hud.stamina}%` }}
              />
            </div>
          </div>
        </div>

        {/* Inferior Direito: Guia rápido de controles */}
        <div className="hidden rounded-2xl border border-slate-700/70 bg-slate-950/75 px-4 py-2.5 text-[11px] text-slate-300 backdrop-blur md:block">
          <span className="font-bold text-white">WASD</span> Mover ·{' '}
          <span className="font-bold text-white">Shift</span> Correr ·{' '}
          <span className="font-bold text-amber-300">Clique Esq.</span> Segurar Chute ·{' '}
          <span className="font-bold text-emerald-300">Clique Dir.</span> Passe ·{' '}
          <span className="font-bold text-sky-300">Q / E / Scroll</span> Curva ·{' '}
          <span className="font-bold text-white">C</span> Zerar Curva
        </div>
      </div>
    </div>
  );
}
