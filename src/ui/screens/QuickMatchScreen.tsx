import { useEffect, useRef, useState } from 'react';
import { Activity, Award, Play, RotateCcw, Volume2, VolumeX } from 'lucide-react';
import { BallImpactPicker } from '@/ui/components/BallImpactPicker';
import {
  MatchEngine,
  type MatchEngineConfig,
  type MatchHudSnapshot,
} from '@/engine/match/matchEngine';
import {
  computePassAccuracy,
  createPlayerMatchStats,
  getRatingVerdict,
  type RatingTier,
} from '@/engine/match/matchRating';

export interface CareerMatchFinishedPayload {
  homeScore: number;
  awayScore: number;
  userGoals: number;
  userAssists: number;
  userRating: number;
}

interface QuickMatchScreenProps {
  onExit: () => void;
  matchConfig?: MatchEngineConfig;
  careerMode?: boolean;
  onCompleteCareerMatch?: (payload: CareerMatchFinishedPayload) => void;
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
  stats: createPlayerMatchStats(),
  stamina: 100,
  curveSetting: 0,
  shotStyle: 'normal',
  ballImpact: { x: 0, y: 0.25 },
  ballSpeedKmh: 0,
  muted: false,
  fps: 60,
  tacticalDebugEnabled: false,
  tacticalSummary: null,
};

function getRatingColors(tier: RatingTier): {
  text: string;
  badgeBg: string;
  barBg: string;
} {
  switch (tier) {
    case 'legend':
      return {
        text: 'text-[#fde047]',
        badgeBg: 'border-[#facc15]/60 bg-[#3a2f0b]/95 text-[#fde047]',
        barBg: 'bg-gradient-to-r from-[#22c55e] to-[#facc15]',
      };
    case 'great':
      return {
        text: 'text-[#4ade80]',
        badgeBg: 'border-[#4ade80]/55 bg-[#12311d]/95 text-[#4ade80]',
        barBg: 'bg-[#22c55e]',
      };
    case 'good':
      return {
        text: 'text-[#86efac]',
        badgeBg: 'border-[#86efac]/45 bg-[#162a20]/95 text-[#86efac]',
        barBg: 'bg-[#4ade80]',
      };
    case 'average':
      return {
        text: 'text-[#fbbf24]',
        badgeBg: 'border-[#fbbf24]/45 bg-[#2d2410]/95 text-[#fde68a]',
        barBg: 'bg-[#f59e0b]',
      };
    case 'poor':
      return {
        text: 'text-[#f87171]',
        badgeBg: 'border-[#f87171]/50 bg-[#2f1414]/95 text-[#fca5a5]',
        barBg: 'bg-[#ef4444]',
      };
  }
}

function formatDelta(delta: number): string {
  const sign = delta >= 0 ? '+' : '';
  return `${sign}${delta.toFixed(2)}`;
}

export function QuickMatchScreen({
  onExit,
  matchConfig,
  careerMode = false,
  onCompleteCareerMatch,
}: QuickMatchScreenProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<MatchEngine | null>(null);
  const [hud, setHud] = useState<MatchHudSnapshot>(() => ({
    ...INITIAL_HUD,
    homeClub: matchConfig?.homeClub ?? INITIAL_HUD.homeClub,
    awayClub: matchConfig?.awayClub ?? INITIAL_HUD.awayClub,
  }));

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const engine = new MatchEngine(
      canvas,
      (snapshot) => {
        setHud(snapshot);
      },
      matchConfig,
    );
    engineRef.current = engine;
    engine.start();

    return () => {
      engine.destroy();
      engineRef.current = null;
    };
  }, [matchConfig]);

  const curvePercent = Math.round(hud.curveSetting * 100);
  const curveLabel =
    Math.abs(curvePercent) < 5
      ? 'Reta'
      : curvePercent > 0
        ? `Dir +${curvePercent}%`
        : `Esq ${curvePercent}%`;

  const minuteFormatted = `${String(hud.displayMinute).padStart(2, '0')}'`;
  const verdict = getRatingVerdict(hud.stats.rating);
  const ratingColors = getRatingColors(verdict.tier);
  const totalShots = hud.stats.shotsOnTarget + hud.stats.shotsOffTarget;
  const totalPasses = hud.stats.passesCompleted + hud.stats.passesMissed;
  const passAccuracy = computePassAccuracy(hud.stats);

  const setPieceBadge = hud.setPiece
    ? {
        label:
          hud.setPiece.kind === 'throw_in'
            ? 'LATERAL'
            : hud.setPiece.kind === 'corner'
              ? 'ESCANTEIO'
              : hud.setPiece.kind === 'free_kick'
                ? hud.setPiece.userIsTaker
                  ? 'FALTA • SUA COBRANÇA'
                  : 'FALTA'
                : hud.setPiece.kind === 'penalty'
                  ? hud.setPiece.userIsTaker
                    ? 'PÊNALTI • MIRE E CHUTE'
                    : 'PÊNALTI'
                  : 'TIRO DE META',
        shortName:
          hud.setPiece.team === 'home'
            ? hud.homeClub.shortName
            : hud.awayClub.shortName,
        isHome: hud.setPiece.team === 'home',
      }
    : null;

  const matchOutcome =
    hud.homeScore > hud.awayScore
      ? { label: 'VITÓRIA!', color: 'text-[#4ade80]' }
      : hud.homeScore < hud.awayScore
        ? { label: 'DERROTA', color: 'text-[#f87171]' }
        : { label: 'EMPATE', color: 'text-[#facc15]' };

  const staminaColor =
    hud.stamina > 50
      ? 'bg-[#25e61e]'
      : hud.stamina > 25
        ? 'bg-[#facc15]'
        : 'bg-[#ef4444]';

  // Destaques para o resumo pós-jogo (prioriza eventos de maior impacto, ou mostra últimos 12)
  const timelineEvents = [...hud.stats.timeline].reverse().slice(0, 12);

  return (
    <div className="relative h-screen w-screen overflow-hidden bg-[#9e9990] select-none">
      {/* Canvas HD 60 FPS — 22 atletas */}
      <canvas
        ref={canvasRef}
        className="block h-full w-full cursor-crosshair"
      />

      {/* Topo: Placar TV + Nota ao Vivo à Esquerda | Controles + Feed de Eventos à Direita */}
      <div className="pointer-events-none absolute inset-x-0 top-0 flex flex-wrap items-start justify-between gap-2 p-2.5">
        <div className="pointer-events-auto flex flex-wrap items-stretch gap-1.5">
          {/* Placar TV */}
          <div className="flex overflow-hidden rounded border border-black/50 bg-[#141a21]/92 text-white shadow-lg">
            <div className="flex flex-col text-xs font-extrabold tracking-wide">
              <div className="flex items-center">
                <span className="w-7 bg-[#252d36] py-0.5 text-center text-white tabular-nums">
                  {hud.homeScore}
                </span>
                <span
                  className="w-16 px-2 py-0.5 uppercase"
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
                  className="w-16 px-2 py-0.5 uppercase"
                  style={{ backgroundColor: hud.awayClub.badgeColor }}
                >
                  {hud.awayClub.shortName}
                </span>
              </div>
            </div>

            <div className="flex min-w-[62px] flex-col items-center justify-center border-l border-white/15 bg-[#1f262e] px-2 leading-tight">
              <span className="text-[10px] font-bold text-slate-300">
                {hud.half}º TEMPO
              </span>
              <span className="text-base font-black text-[#4ade80] tabular-nums">
                {minuteFormatted}
              </span>
            </div>
          </div>

          {/* Nota da Partida ao Vivo + Mini Contadores (#9) */}
          <div className="flex items-center gap-2.5 rounded border border-black/45 bg-[#141a21]/90 px-2.5 py-1 text-white shadow-lg">
            <div className="flex flex-col items-center leading-none">
              <span className="text-[9px] font-bold tracking-wider text-slate-400 uppercase">
                Nota
              </span>
              <span
                className={`text-base font-black tabular-nums ${ratingColors.text}`}
              >
                {hud.stats.rating.toFixed(1)}
              </span>
            </div>

            <div className="h-6 w-px bg-white/15" />

            <div className="hidden items-center gap-2.5 text-[11px] font-bold text-slate-200 sm:flex">
              <span title="Gols marcados">
                <span className="text-slate-400">G </span>
                <span className="text-white tabular-nums">{hud.stats.goals}</span>
              </span>
              <span title="Assistências">
                <span className="text-slate-400">A </span>
                <span className="text-white tabular-nums">{hud.stats.assists}</span>
              </span>
              <span title="Finalizações no gol / total">
                <span className="text-slate-400">FIN </span>
                <span className="text-white tabular-nums">
                  {hud.stats.shotsOnTarget}/{totalShots}
                </span>
              </span>
              <span title="Passes certos / total">
                <span className="text-slate-400">PAS </span>
                <span className="text-white tabular-nums">
                  {hud.stats.passesCompleted}/{totalPasses}
                </span>
              </span>
              <span title="Desarmes e interceptações">
                <span className="text-slate-400">DES </span>
                <span className="text-white tabular-nums">{hud.stats.tacklesWon}</span>
              </span>
            </div>
          </div>

          {setPieceBadge && (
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
          )}
        </div>

        {/* Coluna Direita: Botões + Feed ao vivo de eventos de nota */}
        <div className="flex flex-col items-end gap-2">
          <div className="pointer-events-auto flex items-center gap-1.5">
            <span className="rounded border border-black/40 bg-[#141a21]/80 px-2 py-1 text-[11px] font-bold text-slate-200 tabular-nums shadow">
              {hud.fps} FPS
            </span>

            <button
              type="button"
              onClick={() => engineRef.current?.toggleTacticalDebug()}
              title="Alternar Raio-X Tático da IA (F3)"
              className={`flex cursor-pointer items-center gap-1 rounded border px-2 py-1 text-xs font-extrabold shadow ${
                hud.tacticalDebugEnabled
                  ? 'border-[#38bdf8] bg-[#0c2638]/95 text-[#38bdf8]'
                  : 'nss-btn text-[#1f2937]'
              }`}
            >
              <Activity className="h-3.5 w-3.5" />
              IA (F3)
            </button>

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

          {hud.phase !== 'fulltime' && hud.stats.recentEvents.length > 0 && (
            <div className="hidden flex-col items-end gap-1 sm:flex">
              {[...hud.stats.recentEvents].reverse().map((evt) => (
                <div
                  key={evt.id}
                  className={`flex items-center gap-1.5 rounded border px-2 py-0.5 text-[11px] font-bold shadow ${
                    evt.positive
                      ? 'border-[#4ade80]/35 bg-[#102016]/85 text-slate-100'
                      : 'border-[#f87171]/35 bg-[#241212]/85 text-slate-100'
                  }`}
                >
                  <span className="text-[10px] text-slate-400 tabular-nums">
                    {evt.minute}&apos;
                  </span>
                  <span>{evt.label}</span>
                  <span
                    className={`font-black tabular-nums ${
                      evt.positive ? 'text-[#4ade80]' : 'text-[#f87171]'
                    }`}
                  >
                    {formatDelta(evt.delta)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Overlay de Intervalo (45') */}
      {hud.phase === 'halftime' && (
        <div className="absolute inset-0 flex items-center justify-center bg-black/45 p-4 backdrop-blur-[1px]">
          <div className="w-full max-w-md overflow-hidden rounded-lg border border-white/25 bg-[#141a21]/95 text-center text-white shadow-2xl">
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

              <div className="rounded border border-white/10 bg-black/30 px-3 py-2.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-slate-300">
                    Sua Nota no 1º Tempo (#9)
                  </span>
                  <span className={`text-base font-black tabular-nums ${ratingColors.text}`}>
                    {hud.stats.rating.toFixed(1)} / 10
                  </span>
                </div>
                <div className="mt-2 grid grid-cols-4 gap-1.5 text-[11px]">
                  <div className="rounded bg-white/5 py-1">
                    <div className="text-slate-400">Gols</div>
                    <div className="font-black text-white tabular-nums">{hud.stats.goals}</div>
                  </div>
                  <div className="rounded bg-white/5 py-1">
                    <div className="text-slate-400">Assist.</div>
                    <div className="font-black text-white tabular-nums">{hud.stats.assists}</div>
                  </div>
                  <div className="rounded bg-white/5 py-1">
                    <div className="text-slate-400">Passes</div>
                    <div className="font-black text-white tabular-nums">
                      {hud.stats.passesCompleted}/{totalPasses}
                    </div>
                  </div>
                  <div className="rounded bg-white/5 py-1">
                    <div className="text-slate-400">Desarmes</div>
                    <div className="font-black text-white tabular-nums">{hud.stats.tacklesWon}</div>
                  </div>
                </div>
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

      {/* Overlay de Fim de Jogo (90') — Resumo Pós-Jogo Completo */}
      {hud.phase === 'fulltime' && (
        <div className="absolute inset-0 flex items-center justify-center bg-black/55 p-4 backdrop-blur-[2px]">
          <div className="w-full max-w-lg overflow-hidden rounded-lg border border-white/25 bg-[#141a21]/96 text-white shadow-2xl">
            <div className="flex items-center justify-between bg-[#232b34] px-4 py-2.5">
              <span className="text-xs font-black tracking-widest text-slate-300 uppercase">
                Fim de Jogo • 90&apos;
              </span>
              <span className={`text-xs font-black tracking-wider uppercase ${matchOutcome.color}`}>
                {matchOutcome.label}
              </span>
            </div>

            <div className="space-y-4 p-5">
              {/* Placar Final */}
              <div className="text-center">
                <p className="text-xs font-semibold text-slate-300">
                  {hud.homeClub.name} vs {hud.awayClub.name}
                </p>
                <div className="mt-1 flex items-center justify-center gap-4 text-lg font-black">
                  <span className="text-[#fde047]">{hud.homeClub.shortName}</span>
                  <span className="rounded bg-black/55 px-3.5 py-1 text-2xl tabular-nums">
                    {hud.homeScore} - {hud.awayScore}
                  </span>
                  <span className="text-[#f87171]">{hud.awayClub.shortName}</span>
                </div>
              </div>

              {/* Cartão Principal: Nota da Partida (0.0 a 10.0) */}
              <div className="rounded-md border border-white/15 bg-[#1b232c] p-3.5">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <p className="text-[10px] font-bold tracking-wider text-slate-400 uppercase">
                      Atuação Individual • #9 Centroavante
                    </p>
                    <div className="mt-1 flex items-center gap-2">
                      <span
                        className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 text-xs font-extrabold ${ratingColors.badgeBg}`}
                      >
                        <Award className="h-3.5 w-3.5" />
                        {verdict.label}
                      </span>
                    </div>
                  </div>
                  <div className="text-right leading-none">
                    <span className={`text-3xl font-black tabular-nums ${ratingColors.text}`}>
                      {hud.stats.rating.toFixed(1)}
                    </span>
                    <span className="ml-1 text-xs font-bold text-slate-400">/ 10</span>
                  </div>
                </div>
                <div className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-black/50">
                  <div
                    className={`h-full transition-all duration-300 ${ratingColors.barBg}`}
                    style={{ width: `${Math.min(100, Math.max(0, hud.stats.rating * 10))}%` }}
                  />
                </div>
              </div>

              {/* Grid de Estatísticas Individuais */}
              <div className="grid grid-cols-3 gap-2 text-center text-xs">
                <div className="rounded border border-white/10 bg-black/30 px-2 py-2">
                  <div className="text-[10px] font-bold text-slate-400 uppercase">Gols</div>
                  <div className="mt-0.5 text-lg font-black text-white tabular-nums">
                    {hud.stats.goals}
                  </div>
                </div>
                <div className="rounded border border-white/10 bg-black/30 px-2 py-2">
                  <div className="text-[10px] font-bold text-slate-400 uppercase">
                    Assistências
                  </div>
                  <div className="mt-0.5 text-lg font-black text-white tabular-nums">
                    {hud.stats.assists}
                  </div>
                </div>
                <div className="rounded border border-white/10 bg-black/30 px-2 py-2">
                  <div className="text-[10px] font-bold text-slate-400 uppercase">
                    Finalizações
                  </div>
                  <div className="mt-0.5 text-lg font-black text-white tabular-nums">
                    {hud.stats.shotsOnTarget}/{totalShots}
                  </div>
                </div>
                <div className="rounded border border-white/10 bg-black/30 px-2 py-2">
                  <div className="text-[10px] font-bold text-slate-400 uppercase">
                    Passes
                  </div>
                  <div className="mt-0.5 text-sm font-black text-white tabular-nums">
                    {hud.stats.passesCompleted}/{totalPasses}
                    {passAccuracy !== null && (
                      <span className="ml-1 text-[11px] font-bold text-[#4ade80]">
                        ({passAccuracy}%)
                      </span>
                    )}
                  </div>
                </div>
                <div className="rounded border border-white/10 bg-black/30 px-2 py-2">
                  <div className="text-[10px] font-bold text-slate-400 uppercase">
                    Desarmes
                  </div>
                  <div className="mt-0.5 text-sm font-black text-white tabular-nums">
                    {hud.stats.tacklesWon}
                  </div>
                </div>
                <div className="rounded border border-white/10 bg-black/30 px-2 py-2">
                  <div className="text-[10px] font-bold text-slate-400 uppercase">
                    Perdas
                  </div>
                  <div className="mt-0.5 text-sm font-black text-[#fca5a5] tabular-nums">
                    {hud.stats.possessionsLost}
                  </div>
                </div>
              </div>

              {/* Destaques / Log da Partida */}
              <div className="rounded border border-white/10 bg-black/30 p-2.5">
                <p className="mb-1.5 text-[10px] font-extrabold tracking-wider text-slate-400 uppercase">
                  Registro de Eventos ({hud.stats.timeline.length})
                </p>
                {timelineEvents.length === 0 ? (
                  <p className="py-2 text-center text-xs text-slate-400">
                    Nenhum evento decisivo registrado nesta partida.
                  </p>
                ) : (
                  <div className="max-h-28 space-y-1 overflow-y-auto pr-1 text-xs">
                    {timelineEvents.map((evt) => (
                      <div
                        key={evt.id}
                        className="flex items-center justify-between rounded bg-white/5 px-2 py-1"
                      >
                        <div className="flex items-center gap-2">
                          <span className="w-7 text-[11px] font-bold text-slate-400 tabular-nums">
                            {evt.minute}&apos;
                          </span>
                          <span className="font-semibold text-slate-100">
                            {evt.label}
                          </span>
                        </div>
                        <span
                          className={`font-black tabular-nums ${
                            evt.positive ? 'text-[#4ade80]' : 'text-[#f87171]'
                          }`}
                        >
                          {formatDelta(evt.delta)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="flex items-center justify-center gap-2 pt-1">
                {careerMode && onCompleteCareerMatch ? (
                  <button
                    type="button"
                    onClick={() =>
                      onCompleteCareerMatch({
                        homeScore: hud.homeScore,
                        awayScore: hud.awayScore,
                        userGoals: hud.stats.goals,
                        userAssists: hud.stats.assists,
                        userRating: hud.stats.rating,
                      })
                    }
                    className="nss-btn nss-btn-active flex items-center gap-1.5 rounded px-4 py-2 text-xs font-black text-[#0f2910]"
                  >
                    <Award className="h-3.5 w-3.5" />
                    Finalizar Rodada &amp; Receber Salário
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => engineRef.current?.restartMatch()}
                      className="nss-btn nss-btn-active flex items-center gap-1.5 rounded px-4 py-2 text-xs font-black text-[#0f2910]"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      Jogar Novamente (Espaço)
                    </button>
                    <button
                      type="button"
                      onClick={onExit}
                      className="nss-btn rounded px-4 py-2 text-xs font-extrabold text-[#1f2937]"
                    >
                      Voltar ao Menu
                    </button>
                  </>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Painel compacto de Raio-X Tático (F3) */}
      {hud.tacticalDebugEnabled && hud.tacticalSummary && (
        <div className="pointer-events-none absolute bottom-20 left-3 w-64 rounded border border-[#38bdf8]/50 bg-[#0b131d]/90 p-2.5 font-mono text-[11px] text-slate-200 shadow-xl">
          <div className="mb-1.5 flex items-center justify-between border-b border-white/10 pb-1">
            <span className="font-bold text-[#38bdf8]">RAIO-X IA (F3)</span>
            <span className="text-[10px] text-slate-400">
              {hud.tacticalSummary.ballZone}
            </span>
          </div>
          <div className="grid grid-cols-2 gap-x-2 gap-y-0.5 text-[10px]">
            <span className="text-slate-400">Posse:</span>
            <span className="text-right font-bold text-white">
              {hud.tacticalSummary.possessionTeam === 'home'
                ? hud.homeClub.shortName
                : hud.tacticalSummary.possessionTeam === 'away'
                  ? hud.awayClub.shortName
                  : 'LIVRE'}
            </span>
            <span className="text-slate-400">Aglomeração:</span>
            <span className="text-right font-bold text-amber-300">
              {hud.tacticalSummary.crowdingPairs} pares
            </span>
            <span className="text-slate-400">Espaçamento:</span>
            <span className="text-right font-bold text-slate-100">
              {hud.tacticalSummary.homeSpreadM}m / {hud.tacticalSummary.awaySpreadM}m
            </span>
            <span className="text-slate-400">GK Vis / Casa:</span>
            <span className="text-right font-bold text-[#38bdf8]">
              {hud.tacticalSummary.awayGkIntent} / {hud.tacticalSummary.homeGkIntent}
            </span>
          </div>
          <div className="mt-1.5 flex flex-wrap gap-1.5 border-t border-white/10 pt-1 text-[9px]">
            <span className="text-[#facc15]">■ CARRY</span>
            <span className="text-[#4ade80]">■ RUN/OVLP</span>
            <span className="text-[#ef4444]">■ PRESS/TCK</span>
            <span className="text-[#38bdf8]">■ COVER</span>
            <span className="text-[#22d3ee]">■ PASSE</span>
          </div>
        </div>
      )}

      {/* Rodapé: Controle de Efeito/Curva + Fôlego + Velocidade da Bola + Guia Discreto */}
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
                transform: `translate(${-hud.curveSetting * 10}px, ${
                  hud.shotStyle === 'chip' ? 7 : hud.shotStyle === 'low' ? -6 : 0
                }px)`,
              }}
            />
          </button>

          {/* Seletor rápido de tipo de chute (F ou clique) */}
          <div className="flex flex-col gap-0.5">
            <span className="text-[10px] font-extrabold text-[#475569]">
              CHUTE (F)
            </span>
            <div className="flex overflow-hidden rounded border border-[#475569] bg-[#334155] p-0.5 text-[10px] font-black">
              {(
                [
                  { id: 'low', label: 'Rast.' },
                  { id: 'normal', label: 'Norm.' },
                  { id: 'chip', label: 'Cavad.' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => engineRef.current?.setShotStyle(opt.id)}
                  className={`cursor-pointer rounded-sm px-1.5 py-0.5 transition ${
                    hud.shotStyle === opt.id
                      ? opt.id === 'chip'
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

          <div className="h-7 w-px bg-[#94a3b8]" />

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

          {/* Barra compacta de Fôlego */}
          <div className="w-20 leading-tight">
            <div className="flex items-center justify-between text-[10px] font-bold text-[#475569]">
              <span>FÔLEGO</span>
              <span className="font-black text-[#111827] tabular-nums">
                {hud.stamina}%
              </span>
            </div>
            <div className="mt-1 h-2 w-full overflow-hidden rounded-sm border border-[#475569] bg-[#334155]">
              <div
                className={`h-full transition-all duration-75 ${staminaColor}`}
                style={{ width: `${Math.max(0, Math.min(100, hud.stamina))}%` }}
              />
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

        {/* Seletor interativo do ponto de impacto na bola em Faltas e Pênaltis do usuário */}
        {hud.phase === 'set_piece' &&
          hud.setPiece?.userIsTaker &&
          (hud.setPiece.kind === 'free_kick' || hud.setPiece.kind === 'penalty') && (
            <div className="pointer-events-none absolute right-4 bottom-20 z-20">
              <BallImpactPicker
                impact={hud.ballImpact}
                kind={hud.setPiece.kind}
                onChange={(imp) => engineRef.current?.setBallImpact(imp)}
                onReset={() => engineRef.current?.resetBallImpact()}
              />
            </div>
          )}

        <div className="hidden rounded border border-black/40 bg-[#141a21]/82 px-3 py-1.5 text-xs font-semibold text-slate-200 shadow-lg md:block">
          <span className="font-extrabold text-white">WASD+Shift</span> Correr ·{' '}
          <span className="font-extrabold text-[#4ade80]">Esq.</span> Chute/Cabeceio ·{' '}
          <span className="font-extrabold text-[#38bdf8]">Dir.</span> Passe / Bote (+Shift Carrinho) ·{' '}
          <span className="font-extrabold text-white">Espaço/V</span> Corte/Adiantada/Pedir ·{' '}
          <span className="font-extrabold text-[#c084fc]">X</span> Passe Alto ·{' '}
          <span className="font-extrabold text-[#facc15]">F</span> Chute ·{' '}
          <span className="font-extrabold text-[#facc15]">Q/E/Scroll</span> Curva
        </div>
      </div>
    </div>
  );
}
