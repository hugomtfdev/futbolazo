import { useEffect, useRef, useState } from 'react';
import { RotateCcw, Sparkles, Trophy, Volume2, VolumeX } from 'lucide-react';
import { DEFAULT_PLAYER_SKILLS } from '@/engine/match/player';
import { BallImpactPicker } from '@/ui/components/BallImpactPicker';
import {
  TrainingArenaEngine,
  type ArenaHudSnapshot,
  type TrainingArenaConfig,
  type TrainingDrill,
} from '@/engine/match/trainingArenaEngine';

interface TrainingArenaScreenProps {
  onExit: () => void;
  config?: TrainingArenaConfig;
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
  shotStyle: 'normal',
  ballImpact: { x: 0, y: 0.25 },
  ballSpeedKmh: 0,
  drill: 'freeplay',
  muted: false,
  maxedTestPlayer: false,
  activeSkills: { ...DEFAULT_PLAYER_SKILLS },
};

const DRILL_LABELS: Array<{ id: TrainingDrill; keyNum: string; label: string }> = [
  { id: 'freeplay', keyNum: '1', label: 'Livre' },
  { id: 'freekick', keyNum: '2', label: 'Falta' },
  { id: 'penalty', keyNum: '3', label: 'Pênalti' },
];

export function TrainingArenaScreen({ onExit, config }: TrainingArenaScreenProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<TrainingArenaEngine | null>(null);
  const [hud, setHud] = useState<ArenaHudSnapshot>(INITIAL_HUD);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const engine = new TrainingArenaEngine(
      canvas,
      (snapshot) => {
        setHud(snapshot);
      },
      config,
    );
    engineRef.current = engine;
    engine.start();

    return () => {
      engine.destroy();
      engineRef.current = null;
    };
  }, [config]);

  const currentDrillName =
    DRILL_LABELS.find((d) => d.id === hud.drill)?.label ?? 'Treino';

  return (
    <div className="relative h-screen w-screen overflow-hidden bg-[#dcdad2] select-none">
      {/* Canvas HD 1:1 60 FPS */}
      <canvas
        ref={canvasRef}
        className="block h-full w-full cursor-crosshair"
      />

      {/* Topo: Placar TV Compacto à Esquerda (estilo prints 3-5) + Controles à Direita */}
      <div className="pointer-events-none absolute inset-x-0 top-0 flex flex-wrap items-start justify-between gap-2 p-2.5">
        {/* Placar estilo TV NSS 5 no canto superior esquerdo */}
        <div className="pointer-events-auto flex items-stretch gap-1.5">
          <div className="flex overflow-hidden rounded border border-black/50 bg-[#1a1f24]/90 text-white shadow-lg">
            <div className="flex flex-col text-xs font-extrabold tracking-wide">
              <div className="flex items-center">
                <span className="w-7 bg-[#2a3138] py-0.5 text-center text-white tabular-nums">
                  {hud.goals}
                </span>
                <span className="w-24 bg-[#b91c1c] px-2 py-0.5 uppercase">
                  FUTBOLAZO
                </span>
              </div>
              <div className="flex items-center border-t border-black/40">
                <span className="w-7 bg-[#2a3138] py-0.5 text-center text-white tabular-nums">
                  {hud.saves}
                </span>
                <span className="w-24 bg-[#1d4ed8] px-2 py-0.5 uppercase">
                  GOLEIRO
                </span>
              </div>
            </div>
            <div className="flex min-w-[54px] flex-col items-center justify-center border-l border-white/15 bg-[#242a30] px-2 leading-tight">
              <span className="text-[10px] font-bold text-slate-300">SEQ</span>
              <span className="text-base font-black text-[#facc15] tabular-nums">
                {hud.streak}
              </span>
            </div>
          </div>

          <div className="flex flex-col gap-1">
            <div className="flex items-center gap-1.5 rounded border border-black/40 bg-[#1a1f24]/85 px-2.5 py-1 text-xs font-bold text-white shadow-lg">
              <Trophy className="h-4 w-4 text-[#facc15]" />
              <span>{currentDrillName}</span>
              <span className="ml-1 text-[11px] text-slate-300 tabular-nums">
                ({hud.shots} chutes)
              </span>
            </div>
            <div
              className={`rounded border px-2 py-0.5 text-[10px] font-black tracking-wide shadow ${
                hud.maxedTestPlayer
                  ? 'border-[#facc15]/70 bg-[#2b2207]/92 text-[#fde047]'
                  : 'border-black/40 bg-[#1a1f24]/82 text-slate-300'
              }`}
            >
              {hud.maxedTestPlayer ? 'MODO TESTE #99 • ' : 'ATRIBUTOS • '}
              VEL {hud.activeSkills.pace} · CUR {hud.activeSkills.curve} · PAS{' '}
              {hud.activeSkills.passing} · CHU {hud.activeSkills.shooting} · DRB{' '}
              {hud.activeSkills.dribbling}
            </div>
          </div>
        </div>

        {/* Barra direita: Atleta Teste 99 + Modos de treino + Reset + Som + Menu */}
        <div className="pointer-events-auto flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => engineRef.current?.toggleTestPlayer()}
            title="Alternar entre seu atleta e um jogador de teste OVR 99 com fôlego infinito (Tecla T)"
            className={`flex cursor-pointer items-center gap-1 rounded border px-2.5 py-1 text-xs font-black shadow-lg transition ${
              hud.maxedTestPlayer
                ? 'border-[#facc15] bg-[#facc15] text-[#111827]'
                : 'border-[#3c444f] bg-[#1a1f24]/88 text-[#fde047] hover:bg-[#242c37]'
            }`}
          >
            <Sparkles className="h-3.5 w-3.5" />
            {hud.maxedTestPlayer ? 'Teste OVR 99: ON (T)' : 'Teste OVR 99 (T)'}
          </button>
          <div className="flex overflow-hidden rounded border border-[#3c444f] bg-[#1a1f24]/85 p-0.5 shadow-lg">
            {DRILL_LABELS.map((item) => {
              const active = hud.drill === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => engineRef.current?.setDrill(item.id)}
                  className={`cursor-pointer rounded-sm px-2.5 py-1 text-xs font-extrabold transition ${
                    active
                      ? 'nss-green-fill text-[#082406]'
                      : 'text-slate-200 hover:bg-white/10'
                  }`}
                >
                  [{item.keyNum}] {item.label}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => engineRef.current?.resetCurrentDrill()}
            title="Resetar jogada (R)"
            className="nss-btn flex items-center gap-1 rounded px-2.5 py-1 text-xs font-extrabold text-[#1f2937]"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset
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

      {/* Seletor interativo de altura e curva na bola nos treinos de Falta e Pênalti */}
      {(hud.drill === 'freekick' || hud.drill === 'penalty') && (
        <div className="pointer-events-none absolute right-4 bottom-20 z-20">
          <BallImpactPicker
            impact={hud.ballImpact}
            kind={hud.drill === 'penalty' ? 'penalty' : 'free_kick'}
            onChange={(imp) => engineRef.current?.setBallImpact(imp)}
            onReset={() => engineRef.current?.resetBallImpact()}
          />
        </div>
      )}

      {/* Rodapé limpo estilo FIFA/PES: Finalização + Velocímetro e Guia Discreto */}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 flex flex-wrap items-end justify-between gap-2 p-3">
        <div className="pointer-events-auto nss-silver-bar flex items-center gap-3 rounded-md px-3 py-2 text-[#1f2937] shadow-lg">
          <div className="flex flex-col gap-0.5">
            <span className="text-[10px] font-extrabold text-[#475569]">
              FINALIZAÇÃO
            </span>
            <div className="flex overflow-hidden rounded border border-[#475569] bg-[#334155] p-0.5 text-[10px] font-black">
              {(
                [
                  { id: 'normal', label: 'Normal' },
                  { id: 'finesse', label: 'Q Coloc.' },
                  { id: 'chip', label: 'E Cavad.' },
                  { id: 'low', label: 'Rast.' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => engineRef.current?.setShotStyle(opt.id)}
                  className={`cursor-pointer rounded-sm px-1.5 py-0.5 transition ${
                    hud.shotStyle === opt.id
                      ? opt.id === 'finesse'
                        ? 'bg-[#eab308] text-[#111827]'
                        : opt.id === 'chip'
                          ? 'bg-[#7c3aed] text-white'
                          : opt.id === 'low'
                            ? 'bg-[#0284c7] text-white'
                            : 'bg-[#16a34a] text-white'
                      : 'text-slate-200 hover:bg-white/10'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="h-8 w-px bg-[#94a3b8]" />

          <div className="min-w-[58px] text-right leading-tight">
            <p className="text-[10px] font-bold text-[#475569]">VELOCIDADE</p>
            <p className="text-sm font-black text-[#111827] tabular-nums">
              {hud.ballSpeedKmh} km/h
            </p>
          </div>
        </div>

        {/* Guia discreto de controles */}
        <div className="hidden rounded border border-black/40 bg-[#1a1f24]/82 px-3 py-1.5 text-xs font-semibold text-slate-200 shadow-lg md:block">
          <span className="font-extrabold text-white">WASD+Shift</span> Correr ·{' '}
          <span className="font-extrabold text-[#4ade80]">Esq.</span> Chute ·{' '}
          <span className="font-extrabold text-[#facc15]">Q+Esq.</span> Colocado ·{' '}
          <span className="font-extrabold text-[#c084fc]">E+Esq.</span> Cavadinha ·{' '}
          <span className="font-extrabold text-[#38bdf8]">Dir.</span> Passe ·{' '}
          <span className="font-extrabold text-[#c084fc]">X</span> Lob ·{' '}
          <span className="font-extrabold text-white">Espaço</span> Drible ·{' '}
          <span className="font-extrabold text-[#facc15]">T</span> Teste 99 ·{' '}
          <span className="font-extrabold text-white">R</span> Reset
        </div>
      </div>
    </div>
  );
}
