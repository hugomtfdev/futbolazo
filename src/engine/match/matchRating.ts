import { PITCH } from '@/engine/match/pitch';

export type MatchStatEventKind =
  | 'goal'
  | 'assist'
  | 'shot_on_target'
  | 'shot_off_target'
  | 'pass_completed'
  | 'pass_missed'
  | 'tackle_won'
  | 'interception'
  | 'possession_lost'
  | 'foul_won'
  | 'foul_committed';

export interface MatchStatEvent {
  id: number;
  kind: MatchStatEventKind;
  minute: number;
  delta: number;
  label: string;
  positive: boolean;
}

export interface PlayerMatchStats {
  rating: number;
  goals: number;
  assists: number;
  shotsOnTarget: number;
  shotsOffTarget: number;
  passesCompleted: number;
  passesMissed: number;
  tacklesWon: number;
  possessionsLost: number;
  nextEventId: number;
  recentEvents: MatchStatEvent[];
  timeline: MatchStatEvent[];
}

export type RatingTier = 'legend' | 'great' | 'good' | 'average' | 'poor';

export interface RatingVerdict {
  label: string;
  tier: RatingTier;
}

/**
 * Constantes de nota da partida calibradas conforme docs/BALANCE.md (escala 0.0 a 10.0).
 */
export const MATCH_RATING_CONSTANTS = {
  BASE_RATING: 6.0,
  MIN_RATING: 0.0,
  MAX_RATING: 10.0,
  MAX_RECENT_EVENTS: 4,
  DELTAS: {
    goal: 1.2,
    assist: 0.8,
    shot_on_target: 0.25,
    pass_completed: 0.08,
    tackle_won: 0.25,
    interception: 0.25,
    pass_missed: -0.1,
    shot_off_target: -0.15,
    possession_lost: -0.15,
    foul_won: 0.15,
    foul_committed: -0.25,
  } as const satisfies Record<MatchStatEventKind, number>,
  LABELS: {
    goal: 'Gol marcado',
    assist: 'Assistência',
    shot_on_target: 'Chute no gol',
    shot_off_target: 'Chute para fora',
    pass_completed: 'Passe certo',
    pass_missed: 'Passe errado',
    tackle_won: 'Desarme',
    interception: 'Interceptação',
    possession_lost: 'Perda de posse',
    foul_won: 'Falta sofrida',
    foul_committed: 'Falta cometida',
  } as const satisfies Record<MatchStatEventKind, string>,
} as const;

function clampRating(value: number): number {
  const clamped = Math.max(
    MATCH_RATING_CONSTANTS.MIN_RATING,
    Math.min(MATCH_RATING_CONSTANTS.MAX_RATING, value),
  );
  return Math.round(clamped * 100) / 100;
}

export function createPlayerMatchStats(): PlayerMatchStats {
  return {
    rating: MATCH_RATING_CONSTANTS.BASE_RATING,
    goals: 0,
    assists: 0,
    shotsOnTarget: 0,
    shotsOffTarget: 0,
    passesCompleted: 0,
    passesMissed: 0,
    tacklesWon: 0,
    possessionsLost: 0,
    nextEventId: 1,
    recentEvents: [],
    timeline: [],
  };
}

/**
 * Registra uma ação do atleta do usuário na partida, atualizando contadores,
 * nota (0.0 a 10.0) e histórico de eventos.
 */
export function recordPlayerMatchEvent(
  stats: PlayerMatchStats,
  kind: MatchStatEventKind,
  minute: number,
  customLabel?: string,
): MatchStatEvent {
  const delta = MATCH_RATING_CONSTANTS.DELTAS[kind];
  const label = customLabel ?? MATCH_RATING_CONSTANTS.LABELS[kind];

  switch (kind) {
    case 'goal':
      stats.goals += 1;
      // Gol conta como finalização no alvo nas estatísticas sem somar bônus duplicado
      stats.shotsOnTarget += 1;
      break;
    case 'assist':
      stats.assists += 1;
      break;
    case 'shot_on_target':
      stats.shotsOnTarget += 1;
      break;
    case 'shot_off_target':
      stats.shotsOffTarget += 1;
      break;
    case 'pass_completed':
      stats.passesCompleted += 1;
      break;
    case 'pass_missed':
      stats.passesMissed += 1;
      break;
    case 'tackle_won':
    case 'interception':
      stats.tacklesWon += 1;
      break;
    case 'possession_lost':
      stats.possessionsLost += 1;
      break;
    case 'foul_won':
    case 'foul_committed':
      break;
  }

  stats.rating = clampRating(stats.rating + delta);

  const event: MatchStatEvent = {
    id: stats.nextEventId++,
    kind,
    minute: Math.max(0, Math.min(90, Math.round(minute))),
    delta,
    label,
    positive: delta >= 0,
  };

  stats.timeline.push(event);
  stats.recentEvents.push(event);
  if (stats.recentEvents.length > MATCH_RATING_CONSTANTS.MAX_RECENT_EVENTS) {
    stats.recentEvents.shift();
  }

  return event;
}

/**
 * Retorna porcentagem inteira (0..100) de acerto de passes, ou null se nenhum passe foi tentado.
 */
export function computePassAccuracy(stats: PlayerMatchStats): number | null {
  const total = stats.passesCompleted + stats.passesMissed;
  if (total === 0) return null;
  return Math.round((stats.passesCompleted / total) * 100);
}

/**
 * Classifica o desempenho do atleta para exibição no resumo pós-jogo.
 */
export function getRatingVerdict(rating: number): RatingVerdict {
  if (rating >= 8.8) {
    return { label: 'Craque da Partida', tier: 'legend' };
  }
  if (rating >= 7.6) {
    return { label: 'Grande Atuação', tier: 'great' };
  }
  if (rating >= 6.5) {
    return { label: 'Boa Partida', tier: 'good' };
  }
  if (rating >= 5.4) {
    return { label: 'Atuação Regular', tier: 'average' };
  }
  return { label: 'Abaixo do Esperado', tier: 'poor' };
}

/**
 * Classifica um chute carregado do usuário entre finalização ao Gol Norte ('shot')
 * ou lançamento/passe longo ('pass'), evitando penalizar inversões de jogo como chute fora.
 */
export function classifyUserKick(
  kickKind: 'shot' | 'pass',
  ballX: number,
  ballY: number,
  ballVx: number,
  ballVy: number,
): 'shot' | 'pass' {
  if (kickKind === 'pass') return 'pass';
  if (ballY <= 48 && ballVy < -2.0) {
    const timeToNorthLine = -ballY / ballVy;
    if (timeToNorthLine > 0 && timeToNorthLine < 4.5) {
      const projectedX = ballX + ballVx * timeToNorthLine;
      if (
        projectedX >= PITCH.topGoal.leftX - 8.5 &&
        projectedX <= PITCH.topGoal.rightX + 8.5
      ) {
        return 'shot';
      }
    }
  }
  return 'pass';
}

/**
 * Retorna cópia imutável leve para consumo do HUD React sem compartilhar referências mutáveis.
 */
export function snapshotPlayerMatchStats(stats: PlayerMatchStats): PlayerMatchStats {
  return {
    ...stats,
    recentEvents: [...stats.recentEvents],
    timeline: [...stats.timeline],
  };
}
