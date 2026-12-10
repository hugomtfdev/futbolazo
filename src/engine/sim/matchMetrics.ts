import { PITCH } from '@/engine/match/pitch';
import { type TeamSide } from '@/engine/match/matchRules';
import {
  type MatchSimEvent,
  type MatchSimulation,
} from '@/engine/match/matchSimulation';
import { countCrowdingPairs } from '@/engine/ai/tacticalDebug';
import { estimateShotXg } from '@/engine/ai/expectedGoals';

export interface MatchMetrics {
  seed: number;
  simulatedSeconds: number;
  homeGoals: number;
  awayGoals: number;
  totalGoals: number;
  shotsHome: number;
  shotsAway: number;
  postHits: number;
  /** M6: soma de xG das finalizações da partida */
  xgTotal: number;
  xgHome: number;
  xgAway: number;
  avgXgPerShotHome: number;
  avgXgPerShotAway: number;
  passesHome: number;
  passesAway: number;
  passesCompletedHome: number;
  passesCompletedAway: number;
  progressivePassesHome: number;
  progressivePassesAway: number;
  passAccuracyPct: number;
  gkSavesHome: number;
  gkSavesAway: number;
  gkCatches: number;
  gkParries: number;
  gkSaveRatePct: number;
  tacklesHome: number;
  tacklesAway: number;
  interceptionsHome: number;
  interceptionsAway: number;
  turnoversHome: number;
  turnoversAway: number;
  finalThirdEntriesHome: number;
  finalThirdEntriesAway: number;
  deflections: number;
  throwIns: number;
  corners: number;
  goalKicks: number;
  freeKicks: number;
  penalties: number;
  homePossessionPct: number;
  awayPossessionPct: number;
  looseBallPct: number;
  avgPossessionDurationSec: number;
  ballZoneDefHomePct: number;
  ballZoneMidfieldPct: number;
  ballZoneAttHomePct: number;
  avgCrowdingPairs: number;
  maxCrowdingPairs: number;
  avgOutfieldSpeedMs: number;
  aerialBallPct: number;
  deadlockSeconds: number;
  arcadeQualityScore: number;
}

export interface BatchMetricsSummary {
  matches: number;
  wallTimeMs: number;
  simulatedSecondsTotal: number;
  speedupFactor: number;
  homeWins: number;
  draws: number;
  awayWins: number;
  avgGoalsPerMatch: number;
  avgHomeGoals: number;
  avgAwayGoals: number;
  avgShotsPerMatch: number;
  avgXgPerMatch: number;
  avgXgHome: number;
  avgXgAway: number;
  avgXgPerShot: number;
  avgPassesPerMatch: number;
  avgProgressivePassesPerMatch: number;
  avgPassAccuracyPct: number;
  avgGkSavesPerMatch: number;
  avgGkSaveRatePct: number;
  avgGkCatchRatioPct: number;
  avgTacklesPerMatch: number;
  avgInterceptionsPerMatch: number;
  avgFinalThirdEntriesPerMatch: number;
  avgSetPiecesPerMatch: number;
  avgHomePossessionPct: number;
  avgAwayPossessionPct: number;
  avgLooseBallPct: number;
  avgPossessionDurationSec: number;
  avgCrowdingPairs: number;
  avgOutfieldSpeedMs: number;
  avgAerialBallPct: number;
  avgDeadlockSeconds: number;
  p90DeadlockSeconds: number;
  zoneDefHomePct: number;
  zoneMidfieldPct: number;
  zoneAttHomePct: number;
  arcadeQualityScore: number;
  scoreStdDev: number;
  diagnostics: string[];
  results: MatchMetrics[];
}

function round1(v: number): number {
  return Math.round(v * 10) / 10;
}

function round2(v: number): number {
  return Math.round(v * 100) / 100;
}

function round3(v: number): number {
  return Math.round(v * 1000) / 1000;
}

/**
 * Pontua um valor dentro de uma faixa ideal `[minGood, maxGood]`, decaindo suavemente fora dela.
 * Retorna `0..1`.
 */
function rangeScore(
  value: number,
  minGood: number,
  maxGood: number,
  tolerance: number,
): number {
  if (value >= minGood && value <= maxGood) return 1;
  const dist = value < minGood ? minGood - value : value - maxGood;
  return Math.max(0, 1 - dist / Math.max(0.001, tolerance));
}

/**
 * Fitness Function diagnóstica (0..100) para futebol arcade jogável (usada no relatório M1
 * e como base do otimizador evolutivo na M6).
 */
export function computeArcadeQualityScore(metrics: {
  totalGoals: number;
  shotsTotal: number;
  passAccuracyPct: number;
  gkSaveRatePct: number;
  looseBallPct: number;
  avgCrowdingPairs: number;
  deadlockSeconds: number;
  possessionBalanceGapPct: number;
}): number {
  const sGoals = rangeScore(metrics.totalGoals, 2.0, 5.5, 4.0); // 20 pts
  const sShots = rangeScore(metrics.shotsTotal, 8.0, 24.0, 14.0); // 15 pts
  const sPass = rangeScore(metrics.passAccuracyPct, 62, 84, 30); // 15 pts
  const sGk = rangeScore(metrics.gkSaveRatePct, 42, 72, 35); // 15 pts
  const sLoose = rangeScore(metrics.looseBallPct, 14, 42, 30); // 10 pts
  const sCrowd = rangeScore(metrics.avgCrowdingPairs, 0, 2.4, 4.5); // 10 pts
  const sDeadlock = rangeScore(metrics.deadlockSeconds, 0, 2.5, 12.0); // 10 pts
  const sBalance = rangeScore(metrics.possessionBalanceGapPct, 0, 14, 35); // 5 pts

  const total =
    sGoals * 20 +
    sShots * 15 +
    sPass * 15 +
    sGk * 15 +
    sLoose * 10 +
    sCrowd * 10 +
    sDeadlock * 10 +
    sBalance * 5;

  return Math.round(total * 10) / 10;
}

/**
 * Coletor incremental de telemetria futebolística durante uma partida em `MatchSimulation`.
 */
export class MatchTelemetryTracker {
  private readonly seed: number;
  private simulatedSeconds = 0;

  private shotsHome = 0;
  private shotsAway = 0;
  private postHits = 0;
  private xgTotal = 0;
  private xgHome = 0;
  private xgAway = 0;
  private passesHome = 0;
  private passesAway = 0;
  private passesCompletedHome = 0;
  private passesCompletedAway = 0;
  private progressivePassesHome = 0;
  private progressivePassesAway = 0;
  private gkSavesHome = 0;
  private gkSavesAway = 0;
  private gkCatches = 0;
  private gkParries = 0;
  private tacklesHome = 0;
  private tacklesAway = 0;
  private interceptionsHome = 0;
  private interceptionsAway = 0;
  private turnoversHome = 0;
  private turnoversAway = 0;
  private finalThirdEntriesHome = 0;
  private finalThirdEntriesAway = 0;
  private inHomeFinalThird = false;
  private inAwayFinalThird = false;
  private deflections = 0;
  private throwIns = 0;
  private corners = 0;
  private goalKicks = 0;
  private freeKicks = 0;
  private penalties = 0;

  private playingTicks = 0;
  private homePossessionTicks = 0;
  private awayPossessionTicks = 0;
  private looseBallTicks = 0;
  private currentOwnerTeam: TeamSide | null = null;
  private currentSpellSeconds = 0;
  private possessionSpellDurations: number[] = [];

  private pendingPass: {
    team: TeamSide;
    passerId: string | null;
    originY: number;
    age: number;
  } | null = null;

  private zoneDefHomeTicks = 0;
  private zoneMidfieldTicks = 0;
  private zoneAttHomeTicks = 0;
  private aerialTicks = 0;
  private deadlockTicks = 0;

  private sampleTimer = 0;
  private crowdingSamples = 0;
  private crowdingSum = 0;
  private maxCrowding = 0;
  private speedSamples = 0;
  private speedSum = 0;

  constructor(seed = 0) {
    this.seed = seed;
  }

  public recordStep(
    sim: MatchSimulation,
    events: readonly MatchSimEvent[],
    dt: number,
  ): void {
    this.simulatedSeconds += dt;

    for (const evt of events) {
      switch (evt.type) {
        case 'kick': {
          if (evt.kind === 'shot' || evt.kind === 'header') {
            if (evt.team === 'home') this.shotsHome++;
            else this.shotsAway++;
            const shotXg = estimateShotXg({
              x: evt.x,
              y: evt.y,
              attackingNorth: evt.team === 'home',
              isHeader: evt.kind === 'header',
            });
            this.xgTotal += shotXg;
            if (evt.team === 'home') this.xgHome += shotXg;
            else this.xgAway += shotXg;
            this.pendingPass = null;
          } else {
            if (evt.team === 'home') this.passesHome++;
            else this.passesAway++;
            const passer = sim.fieldActors.find((a) => a.kickCooldown >= 0.45 && a.team === evt.team);
            this.pendingPass = {
              team: evt.team,
              passerId: passer?.id ?? null,
              originY: evt.y,
              age: 0,
            };
          }
          break;
        }
        case 'post_hit':
          this.postHits++;
          break;
        case 'gk_save':
          if (evt.team === 'home') this.gkSavesHome++;
          else this.gkSavesAway++;
          if (evt.kind === 'catch') this.gkCatches++;
          else this.gkParries++;
          this.pendingPass = null;
          break;
        case 'tackle_won':
          if (evt.by === 'away') {
            this.tacklesAway++;
            this.turnoversHome++;
          } else {
            this.tacklesHome++;
            this.turnoversAway++;
          }
          this.pendingPass = null;
          break;
        case 'interception':
          if (evt.team === 'home') {
            this.interceptionsHome++;
            this.turnoversAway++;
          } else {
            this.interceptionsAway++;
            this.turnoversHome++;
          }
          this.pendingPass = null;
          break;
        case 'deflection':
          this.deflections++;
          break;
        case 'set_piece_start':
          if (evt.kind === 'throw_in') this.throwIns++;
          else if (evt.kind === 'corner') this.corners++;
          else if (evt.kind === 'free_kick') this.freeKicks++;
          else if (evt.kind === 'penalty') this.penalties++;
          else this.goalKicks++;
          this.pendingPass = null;
          break;
        case 'goal':
          this.pendingPass = null;
          break;
        default:
          break;
      }
    }

    if (sim.rules.phase !== 'playing') {
      if (this.currentOwnerTeam !== null && this.currentSpellSeconds > 0.05) {
        this.possessionSpellDurations.push(this.currentSpellSeconds);
      }
      this.currentOwnerTeam = null;
      this.currentSpellSeconds = 0;
      this.inHomeFinalThird = false;
      this.inAwayFinalThird = false;
      return;
    }

    this.playingTicks++;

    const activeCarrier = sim.fieldActors.find((a) => a.hasBall) ?? null;
    const ownerTeam: TeamSide | null =
      !sim.aiOnly && sim.player.hasBall
        ? 'home'
        : sim.homeGoalkeeper.hasBall
          ? 'home'
          : sim.awayGoalkeeper.hasBall
            ? 'away'
            : activeCarrier
              ? activeCarrier.team
              : null;

    // Resolve passe pendente quando um colega diferente domina a bola
    if (this.pendingPass) {
      this.pendingPass.age += dt;
      if (ownerTeam === this.pendingPass.team) {
        const receiverId = activeCarrier?.id ?? (sim.player.hasBall ? 'user' : null);
        if (receiverId !== this.pendingPass.passerId) {
          const receiverY = activeCarrier ? activeCarrier.y : sim.player.y;
          const progressY =
            this.pendingPass.team === 'home'
              ? this.pendingPass.originY - receiverY
              : receiverY - this.pendingPass.originY;
          if (this.pendingPass.team === 'home') {
            this.passesCompletedHome++;
            if (progressY >= 8.0) this.progressivePassesHome++;
          } else {
            this.passesCompletedAway++;
            if (progressY >= 8.0) this.progressivePassesAway++;
          }
          this.pendingPass = null;
        }
      } else if (ownerTeam !== null || this.pendingPass.age > 3.2) {
        this.pendingPass = null;
      }
    }

    if (ownerTeam === 'home') {
      this.homePossessionTicks++;
    } else if (ownerTeam === 'away') {
      this.awayPossessionTicks++;
    } else {
      this.looseBallTicks++;
    }

    const inHomeAttThirdNow = ownerTeam === 'home' && sim.ball.y <= PITCH.height / 3;
    if (inHomeAttThirdNow && !this.inHomeFinalThird) {
      this.finalThirdEntriesHome++;
    }
    this.inHomeFinalThird = inHomeAttThirdNow;

    const inAwayAttThirdNow = ownerTeam === 'away' && sim.ball.y >= (PITCH.height * 2) / 3;
    if (inAwayAttThirdNow && !this.inAwayFinalThird) {
      this.finalThirdEntriesAway++;
    }
    this.inAwayFinalThird = inAwayAttThirdNow;

    if (ownerTeam !== this.currentOwnerTeam) {
      if (this.currentOwnerTeam !== null && this.currentSpellSeconds > 0.05) {
        this.possessionSpellDurations.push(this.currentSpellSeconds);
      }
      this.currentOwnerTeam = ownerTeam;
      this.currentSpellSeconds = ownerTeam !== null ? dt : 0;
    } else if (ownerTeam !== null) {
      this.currentSpellSeconds += dt;
    }

    if (sim.ball.y <= PITCH.height / 3) {
      this.zoneAttHomeTicks++;
    } else if (sim.ball.y >= (PITCH.height * 2) / 3) {
      this.zoneDefHomeTicks++;
    } else {
      this.zoneMidfieldTicks++;
    }

    if (sim.ball.z > 0.85) {
      this.aerialTicks++;
    }

    const ballSpeed = Math.hypot(sim.ball.vx, sim.ball.vy);
    if (ownerTeam === null && ballSpeed < 0.7 && sim.ball.z < 0.2) {
      this.deadlockTicks++;
    }

    // Amostragem espacial periódica (4 Hz) para custo quase nulo
    this.sampleTimer += dt;
    if (this.sampleTimer >= 0.25) {
      this.sampleTimer = 0;
      const positions = sim.aiOnly
        ? sim.fieldActors
        : [sim.player, ...sim.fieldActors];
      const crowd = countCrowdingPairs(positions, 2.8);
      this.crowdingSum += crowd;
      this.crowdingSamples++;
      if (crowd > this.maxCrowding) this.maxCrowding = crowd;

      let totalSpd = 0;
      for (const a of sim.fieldActors) {
        totalSpd += Math.hypot(a.vx, a.vy);
      }
      if (sim.fieldActors.length > 0) {
        this.speedSum += totalSpd / sim.fieldActors.length;
        this.speedSamples++;
      }
    }
  }

  public finalize(sim: MatchSimulation): MatchMetrics {
    if (this.currentOwnerTeam !== null && this.currentSpellSeconds > 0.05) {
      this.possessionSpellDurations.push(this.currentSpellSeconds);
      this.currentOwnerTeam = null;
      this.currentSpellSeconds = 0;
    }

    const safePlay = Math.max(1, this.playingTicks);
    const homeGoals = sim.rules.homeScore;
    const awayGoals = sim.rules.awayScore;
    const totalGoals = homeGoals + awayGoals;
    const totalPasses = this.passesHome + this.passesAway;
    const completedPasses = this.passesCompletedHome + this.passesCompletedAway;
    const passAccuracyPct =
      totalPasses > 0 ? (completedPasses / totalPasses) * 100 : 0;

    const totalSaves = this.gkSavesHome + this.gkSavesAway;
    const gkFaced = totalSaves + totalGoals;
    const gkSaveRatePct = gkFaced > 0 ? (totalSaves / gkFaced) * 100 : 0;

    const homePossessionPct = (this.homePossessionTicks / safePlay) * 100;
    const awayPossessionPct = (this.awayPossessionTicks / safePlay) * 100;
    const looseBallPct = (this.looseBallTicks / safePlay) * 100;

    const avgPossessionDurationSec =
      this.possessionSpellDurations.length > 0
        ? this.possessionSpellDurations.reduce((a, b) => a + b, 0) /
          this.possessionSpellDurations.length
        : 0;

    const avgCrowdingPairs =
      this.crowdingSamples > 0 ? this.crowdingSum / this.crowdingSamples : 0;
    const avgOutfieldSpeedMs =
      this.speedSamples > 0 ? this.speedSum / this.speedSamples : 0;
    const deadlockSeconds = this.deadlockTicks / 60;

    const controlledTotal = Math.max(1, homePossessionPct + awayPossessionPct);
    const homeShare = (homePossessionPct / controlledTotal) * 100;
    const possessionBalanceGapPct = Math.abs(homeShare - 50) * 2;

    const arcadeQualityScore = computeArcadeQualityScore({
      totalGoals,
      shotsTotal: this.shotsHome + this.shotsAway,
      passAccuracyPct,
      gkSaveRatePct,
      looseBallPct,
      avgCrowdingPairs,
      deadlockSeconds,
      possessionBalanceGapPct,
    });

    return {
      seed: this.seed,
      simulatedSeconds: round1(this.simulatedSeconds),
      homeGoals,
      awayGoals,
      totalGoals,
      shotsHome: this.shotsHome,
      shotsAway: this.shotsAway,
      postHits: this.postHits,
      xgTotal: round2(this.xgTotal),
      xgHome: round2(this.xgHome),
      xgAway: round2(this.xgAway),
      avgXgPerShotHome: this.shotsHome > 0 ? round3(this.xgHome / this.shotsHome) : 0,
      avgXgPerShotAway: this.shotsAway > 0 ? round3(this.xgAway / this.shotsAway) : 0,
      passesHome: this.passesHome,
      passesAway: this.passesAway,
      passesCompletedHome: this.passesCompletedHome,
      passesCompletedAway: this.passesCompletedAway,
      progressivePassesHome: this.progressivePassesHome,
      progressivePassesAway: this.progressivePassesAway,
      passAccuracyPct: round1(passAccuracyPct),
      gkSavesHome: this.gkSavesHome,
      gkSavesAway: this.gkSavesAway,
      gkCatches: this.gkCatches,
      gkParries: this.gkParries,
      gkSaveRatePct: round1(gkSaveRatePct),
      tacklesHome: this.tacklesHome,
      tacklesAway: this.tacklesAway,
      interceptionsHome: this.interceptionsHome,
      interceptionsAway: this.interceptionsAway,
      turnoversHome: this.turnoversHome,
      turnoversAway: this.turnoversAway,
      finalThirdEntriesHome: this.finalThirdEntriesHome,
      finalThirdEntriesAway: this.finalThirdEntriesAway,
      deflections: this.deflections,
      throwIns: this.throwIns,
      corners: this.corners,
      goalKicks: this.goalKicks,
      freeKicks: this.freeKicks,
      penalties: this.penalties,
      homePossessionPct: round1(homePossessionPct),
      awayPossessionPct: round1(awayPossessionPct),
      looseBallPct: round1(looseBallPct),
      avgPossessionDurationSec: round2(avgPossessionDurationSec),
      ballZoneDefHomePct: round1((this.zoneDefHomeTicks / safePlay) * 100),
      ballZoneMidfieldPct: round1((this.zoneMidfieldTicks / safePlay) * 100),
      ballZoneAttHomePct: round1((this.zoneAttHomeTicks / safePlay) * 100),
      avgCrowdingPairs: round2(avgCrowdingPairs),
      maxCrowdingPairs: this.maxCrowding,
      avgOutfieldSpeedMs: round2(avgOutfieldSpeedMs),
      aerialBallPct: round1((this.aerialTicks / safePlay) * 100),
      deadlockSeconds: round2(deadlockSeconds),
      arcadeQualityScore,
    };
  }
}

export function diagnoseBatchMetrics(summary: Omit<BatchMetricsSummary, 'diagnostics'>): string[] {
  const notes: string[] = [];

  if (summary.avgGoalsPerMatch < 1.5) {
    notes.push('Poucos gols por jogo (< 1.5): ataque pouco letal ou goleiros bloqueando demais.');
  } else if (summary.avgGoalsPerMatch > 6.5) {
    notes.push('Excesso de gols (> 6.5/jogo): defesa aberta demais ou goleiros vulneráveis.');
  }

  if (summary.avgShotsPerMatch < 7) {
    notes.push('Baixo volume de finalizações (< 7/jogo): IA retém demais ou não cria infiltrações.');
  }

  if (summary.avgPassAccuracyPct < 55) {
    notes.push(`Precisão de passe baixa (${summary.avgPassAccuracyPct}%): linhas de passe ou timing de interceptação precisam de TTI real (M4).`);
  }

  if (summary.avgGkSaveRatePct < 38) {
    notes.push(`Taxa de defesa dos goleiros baixa (${summary.avgGkSaveRatePct}%): posicionamento/mergulho precisa do Solver 3.0 (M5).`);
  } else if (summary.avgGkSaveRatePct > 78) {
    notes.push(`Goleiros defendendo demais (${summary.avgGkSaveRatePct}%): calibrar reação humana (M5).`);
  }

  if (summary.avgLooseBallPct > 45) {
    notes.push(`Bola solta demais (${summary.avgLooseBallPct}% do tempo): perseguição e primeiro toque da IA precisam de TTI/condução física (M2/M4).`);
  }

  if (summary.avgCrowdingPairs > 2.8) {
    notes.push(`Aglomeração alta (${summary.avgCrowdingPairs} pares < 2.8m): melhorar espaçamento e papéis no Diretor Tático (M4).`);
  }

  if (summary.avgDeadlockSeconds > 3.0) {
    notes.push(`Bola travada/parada (${summary.avgDeadlockSeconds}s/jogo): checar disputa de bola livre e bolas paradas.`);
  }

  if (summary.avgPossessionDurationSec < 1.2) {
    notes.push(`Posses muito curtas (${summary.avgPossessionDurationSec}s): efeito ping-pong / desarme instantâneo.`);
  }

  if (notes.length === 0) {
    notes.push('Métricas dentro das faixas saudáveis de futebol arcade!');
  }

  return notes;
}

export function aggregateBatchMetrics(
  results: MatchMetrics[],
  wallTimeMs: number,
): BatchMetricsSummary {
  const n = Math.max(1, results.length);
  const mean = (fn: (m: MatchMetrics) => number): number =>
    results.reduce((acc, item) => acc + fn(item), 0) / n;

  let homeWins = 0;
  let draws = 0;
  let awayWins = 0;
  let simulatedSecondsTotal = 0;
  let totalCatches = 0;
  let totalSaves = 0;

  for (const r of results) {
    simulatedSecondsTotal += r.simulatedSeconds;
    totalCatches += r.gkCatches;
    totalSaves += r.gkSavesHome + r.gkSavesAway;
    if (r.homeGoals > r.awayGoals) homeWins++;
    else if (r.awayGoals > r.homeGoals) awayWins++;
    else draws++;
  }

  const avgGoalsPerMatch = round2(mean((m) => m.totalGoals));
  const avgHomeGoals = round2(mean((m) => m.homeGoals));
  const avgAwayGoals = round2(mean((m) => m.awayGoals));
  const avgShotsPerMatch = round1(mean((m) => m.shotsHome + m.shotsAway));
  const totalShots = results.reduce((acc, m) => acc + m.shotsHome + m.shotsAway, 0);
  const totalXg = results.reduce((acc, m) => acc + m.xgTotal, 0);
  const avgXgPerMatch = round2(mean((m) => m.xgTotal));
  const avgXgHome = round2(mean((m) => m.xgHome));
  const avgXgAway = round2(mean((m) => m.xgAway));
  const avgXgPerShot = totalShots > 0 ? round3(totalXg / totalShots) : 0;
  const avgPassesPerMatch = round1(mean((m) => m.passesHome + m.passesAway));
  const avgProgressivePassesPerMatch = round1(
    mean((m) => m.progressivePassesHome + m.progressivePassesAway),
  );
  const avgPassAccuracyPct = round1(mean((m) => m.passAccuracyPct));
  const avgGkSavesPerMatch = round1(mean((m) => m.gkSavesHome + m.gkSavesAway));
  const avgGkSaveRatePct = round1(mean((m) => m.gkSaveRatePct));
  const avgGkCatchRatioPct =
    totalSaves > 0 ? round1((totalCatches / totalSaves) * 100) : 0;
  const avgTacklesPerMatch = round1(mean((m) => m.tacklesHome + m.tacklesAway));
  const avgInterceptionsPerMatch = round1(
    mean((m) => m.interceptionsHome + m.interceptionsAway),
  );
  const avgFinalThirdEntriesPerMatch = round1(
    mean((m) => m.finalThirdEntriesHome + m.finalThirdEntriesAway),
  );
  const avgSetPiecesPerMatch = round1(
    mean((m) => m.throwIns + m.corners + m.goalKicks + m.freeKicks + m.penalties),
  );
  const avgHomePossessionPct = round1(mean((m) => m.homePossessionPct));
  const avgAwayPossessionPct = round1(mean((m) => m.awayPossessionPct));
  const avgLooseBallPct = round1(mean((m) => m.looseBallPct));
  const avgPossessionDurationSec = round2(
    mean((m) => m.avgPossessionDurationSec),
  );
  const avgCrowdingPairs = round2(mean((m) => m.avgCrowdingPairs));
  const avgOutfieldSpeedMs = round2(mean((m) => m.avgOutfieldSpeedMs));
  const avgAerialBallPct = round1(mean((m) => m.aerialBallPct));
  const avgDeadlockSeconds = round2(mean((m) => m.deadlockSeconds));
  const sortedDeadlocks = results.map((r) => r.deadlockSeconds).sort((a, b) => a - b);
  const p90Index = Math.min(
    sortedDeadlocks.length - 1,
    Math.max(0, Math.ceil(0.9 * sortedDeadlocks.length) - 1),
  );
  const p90DeadlockSeconds = round2(sortedDeadlocks[p90Index] ?? 0);
  const zoneDefHomePct = round1(mean((m) => m.ballZoneDefHomePct));
  const zoneMidfieldPct = round1(mean((m) => m.ballZoneMidfieldPct));
  const zoneAttHomePct = round1(mean((m) => m.ballZoneAttHomePct));
  const scoreMean = mean((m) => m.arcadeQualityScore);
  const arcadeQualityScore = round1(scoreMean);
  const scoreVariance = mean((m) => (m.arcadeQualityScore - scoreMean) ** 2);
  const scoreStdDev = round2(Math.sqrt(scoreVariance));
  const speedupFactor =
    wallTimeMs > 0 ? Math.round((simulatedSecondsTotal * 1000) / wallTimeMs) : 0;

  const baseSummary: Omit<BatchMetricsSummary, 'diagnostics'> = {
    matches: results.length,
    wallTimeMs: round1(wallTimeMs),
    simulatedSecondsTotal: round1(simulatedSecondsTotal),
    speedupFactor,
    homeWins,
    draws,
    awayWins,
    avgGoalsPerMatch,
    avgHomeGoals,
    avgAwayGoals,
    avgShotsPerMatch,
    avgXgPerMatch,
    avgXgHome,
    avgXgAway,
    avgXgPerShot,
    avgPassesPerMatch,
    avgProgressivePassesPerMatch,
    avgPassAccuracyPct,
    avgGkSavesPerMatch,
    avgGkSaveRatePct,
    avgGkCatchRatioPct,
    avgTacklesPerMatch,
    avgInterceptionsPerMatch,
    avgFinalThirdEntriesPerMatch,
    avgSetPiecesPerMatch,
    avgHomePossessionPct,
    avgAwayPossessionPct,
    avgLooseBallPct,
    avgPossessionDurationSec,
    avgCrowdingPairs,
    avgOutfieldSpeedMs,
    avgAerialBallPct,
    avgDeadlockSeconds,
    p90DeadlockSeconds,
    zoneDefHomePct,
    zoneMidfieldPct,
    zoneAttHomePct,
    arcadeQualityScore,
    scoreStdDev,
    results,
  };

  return {
    ...baseSummary,
    diagnostics: diagnoseBatchMetrics(baseSummary),
  };
}
