import { useEffect, useRef, useState } from 'react';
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
  { id: 'freeplay', keyNum: '1', label: 'LIVRE' },
  { id: 'freekick', keyNum: '2', label: 'FALTA' },
  { id: 'penalty', keyNum: '3', label: 'PENALTI' },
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

  const staminaBlocks = 10;
  const filledBlocks = Math.ceil((hud.stamina / 100) * staminaBlocks);
  const staminaBlockColor =
    hud.stamina > 55
      ? 'bg-[#38b764]'
      : hud.stamina > 25
        ? 'bg-[#f7c948]'
        : 'bg-[#d93b3b]';

  const curvePercent = Math.round(hud.curveSetting * 100);
  const curveLabel =
    Math.abs(curvePercent) < 5
      ? 'RETA'
      : curvePercent > 0
        ? `DIR +${curvePercent}%`
        : `ESQ ${curvePercent}%`;

  return (
    <div className="relative h-screen w-screen overflow-hidden bg-[#5a6988] select-none">
      {/* Canvas Pixel-Perfect 60 FPS */}
      <canvas
        ref={canvasRef}
        className="pixel-canvas block h-full w-full cursor-crosshair"
      />

      {/* Barra Superior — Transmissão Esportiva Retrô */}
      <div className="pointer-events-none absolute inset-x-0 top-0 flex flex-wrap items-start justify-between gap-2 p-3">
        {/* Esquerda: Menu + Modos */}
        <div className="pointer-events-auto flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onExit}
            className="pixel-btn bg-[#f5f0dc] px-3 py-1.5 text-[11px] font-bold text-[#181425]"
          >
            ◀ MENU
          </button>

          <div className="pixel-panel-sm flex bg-[#1b2e4b] p-1">
            {DRILL_LABELS.map((item) => {
              const active = hud.drill === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => engineRef.current?.setDrill(item.id)}
                  className={`cursor-pointer px-2.5 py-1 text-[11px] font-bold ${
                    active
                      ? 'bg-[#f7c948] text-[#181425]'
                      : 'text-[#f4f4e8] hover:bg-[#2a4369]'
                  }`}
                >
                  [{item.keyNum}] {item.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Centro: Placar Clássico de TV Esportiva */}
        <div className="pointer-events-auto pixel-panel flex items-center gap-3 bg-[#1b2e4b] px-4 py-2 text-[#f4f4e8]">
          <div className="text-center">
            <p className="text-[9px] text-[#a7f070]">GOLS</p>
            <p className="font-pixel mt-0.5 text-base text-[#f7c948] tabular-nums">
              {hud.goals}
            </p>
          </div>
          <div className="h-7 w-[2px] bg-[#181425]" />
          <div className="text-center">
            <p className="text-[9px] text-[#c0cbdc]">CHUTES</p>
            <p className="font-pixel mt-0.5 text-sm text-[#f4f4e8] tabular-nums">
              {hud.shots}
            </p>
          </div>
          <div className="h-7 w-[2px] bg-[#181425]" />
          <div className="text-center">
            <p className="text-[9px] text-[#5fcde4]">DEFESAS</p>
            <p className="font-pixel mt-0.5 text-sm text-[#5fcde4] tabular-nums">
              {hud.saves}
            </p>
          </div>
          <div className="h-7 w-[2px] bg-[#181425]" />
          <div className="text-center">
            <p className="text-[9px] text-[#f7c948]">SEQ (REC {hud.bestStreak})</p>
            <p className="font-pixel mt-0.5 text-sm text-[#f4f4e8] tabular-nums">
              {hud.streak}
            </p>
          </div>
          <div className="hidden h-7 w-[2px] bg-[#181425] sm:block" />
          <div className="hidden text-right sm:block">
            <p className="text-[9px] text-[#c0cbdc]">BOLA</p>
            <p className="text-xs font-bold text-[#a7f070] tabular-nums">
              {hud.ballSpeedKmh} KM/H
            </p>
          </div>
        </div>

        {/* Direita: Reset e Som */}
        <div className="pointer-events-auto flex items-center gap-2">
          <button
            type="button"
            onClick={() => engineRef.current?.resetCurrentDrill()}
            className="pixel-btn bg-[#f7c948] px-3 py-1.5 text-[11px] font-bold text-[#181425]"
          >
            [R] RESET
          </button>
          <button
            type="button"
            onClick={() => engineRef.current?.toggleMute()}
            className={`pixel-btn px-3 py-1.5 text-[11px] font-bold ${
              hud.muted
                ? 'bg-[#d93b3b] text-[#f4f4e8]'
                : 'bg-[#38b764] text-[#181425]'
            }`}
          >
            {hud.muted ? 'SOM: OFF' : 'SOM: ON'}
          </button>
        </div>
      </div>

      {/* HUD Inferior */}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 flex flex-wrap items-end justify-between gap-3 p-3">
        {/* Inferior Esquerdo: Medidor de Efeito NSS + Stamina em Blocos */}
        <div className="pointer-events-auto pixel-panel flex items-center gap-4 bg-[#f5f0dc] p-2.5 text-[#181425]">
          {/* Bola Pixelada de Efeito (Ponto de Impacto) */}
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => engineRef.current?.resetCurve()}
              title="Clique ou pressione C para zerar a curva"
              className="relative flex h-11 w-11 cursor-pointer items-center justify-center border-[3px] border-[#181425] bg-[#f4f4e8]"
            >
              {/* Gomos estilizados pixelados */}
              <span className="h-4 w-4 border-2 border-[#181425]/40 bg-[#c0cbdc]/50" />
              {/* Ponto vermelho de impacto */}
              <span
                className="absolute h-3 w-3 border-2 border-[#181425] bg-[#d93b3b]"
                style={{
                  transform: `translate(${Math.round(-hud.curveSetting * 12)}px, 0px)`,
                }}
              />
            </button>

            <div className="w-32">
              <div className="flex items-center justify-between text-[10px] font-bold">
                <span>EFEITO</span>
                <span className="text-[#1b2e4b]">{curveLabel}</span>
              </div>
              <div className="mt-1 flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => engineRef.current?.adjustCurve(-0.2)}
                  className="cursor-pointer border-2 border-[#181425] bg-[#1b2e4b] px-1.5 py-0.5 text-[10px] font-bold text-[#f4f4e8]"
                >
                  Q
                </button>
                <div className="relative h-3 flex-1 border-2 border-[#181425] bg-[#2c354d]">
                  <div className="absolute top-0 bottom-0 left-1/2 w-[2px] -translate-x-1/2 bg-[#f4f4e8]/60" />
                  <div
                    className="absolute top-0 bottom-0 bg-[#f7c948]"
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
                  className="cursor-pointer border-2 border-[#181425] bg-[#1b2e4b] px-1.5 py-0.5 text-[10px] font-bold text-[#f4f4e8]"
                >
                  E
                </button>
              </div>
            </div>
          </div>

          <div className="h-10 w-[2px] bg-[#181425]/30" />

          {/* Barra de Stamina em Blocos Retrô */}
          <div className="w-36">
            <div className="flex items-center justify-between text-[10px] font-bold">
              <span>FOLEGO</span>
              <span className="tabular-nums">{hud.stamina}%</span>
            </div>
            <div className="mt-1 flex gap-0.5 border-2 border-[#181425] bg-[#181425] p-0.5">
              {Array.from({ length: staminaBlocks }).map((_, idx) => (
                <div
                  key={idx}
                  className={`h-3 flex-1 ${
                    idx < filledBlocks ? staminaBlockColor : 'bg-[#2c354d]'
                  }`}
                />
              ))}
            </div>
          </div>
        </div>

        {/* Inferior Direito: Controles Retrô */}
        <div className="pixel-panel-sm hidden bg-[#1b2e4b] px-3 py-2 text-[10px] text-[#f4f4e8] md:block">
          <span className="text-[#f7c948]">WASD</span> MOVER ·{' '}
          <span className="text-[#f7c948]">SHIFT</span> CORRER ·{' '}
          <span className="text-[#a7f070]">ESQ</span> CHUTE ·{' '}
          <span className="text-[#5fcde4]">DIR</span> PASSE ·{' '}
          <span className="text-[#f7c948]">Q/E/SCROLL</span> CURVA ·{' '}
          <span className="text-[#f4f4e8]">C</span> ZERAR
        </div>
      </div>
    </div>
  );
}
