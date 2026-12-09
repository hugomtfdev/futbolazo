export type MatchPhase =
  | 'kickoff'
  | 'playing'
  | 'set_piece'
  | 'goal_scored'
  | 'halftime'
  | 'fulltime';

export type TeamSide = 'home' | 'away';

export const MATCH_RULES_CONSTANTS = {
  /** 2 tempos de 90 segundos reais (3 minutos totais), escalados para 0'-45' e 45'-90' */
  HALF_DURATION_SECONDS: 90,
  KICKOFF_HOLD_SECONDS: 0.9,
  GOAL_CELEBRATION_SECONDS: 2.2,
} as const;

export interface MatchRulesState {
  phase: MatchPhase;
  half: 1 | 2;
  halfElapsedSeconds: number;
  halfDurationSeconds: number;
  displayMinute: number;
  homeScore: number;
  awayScore: number;
  kickoffTeam: TeamSide;
  phaseTimer: number;
  lastGoalSide: TeamSide | null;
}

export type MatchRulesEvent =
  | { type: 'kickoff_start'; half: 1 | 2 }
  | { type: 'halftime' }
  | { type: 'fulltime' }
  | { type: 'reset_kickoff'; kickoffTeam: TeamSide };

export function computeDisplayMinute(
  half: 1 | 2,
  halfElapsedSeconds: number,
  halfDurationSeconds: number = MATCH_RULES_CONSTANTS.HALF_DURATION_SECONDS,
): number {
  const safeDuration = Math.max(1, halfDurationSeconds);
  const clamped = Math.max(0, Math.min(safeDuration, halfElapsedSeconds));
  const ratio = clamped / safeDuration;
  const halfMinutes = Math.floor(ratio * 45);
  return half === 1 ? halfMinutes : 45 + halfMinutes;
}

export function createMatchRulesState(
  halfDurationSeconds: number = MATCH_RULES_CONSTANTS.HALF_DURATION_SECONDS,
): MatchRulesState {
  return {
    phase: 'kickoff',
    half: 1,
    halfElapsedSeconds: 0,
    halfDurationSeconds: Math.max(1, halfDurationSeconds),
    displayMinute: 0,
    homeScore: 0,
    awayScore: 0,
    kickoffTeam: 'home',
    phaseTimer: MATCH_RULES_CONSTANTS.KICKOFF_HOLD_SECONDS,
    lastGoalSide: null,
  };
}

/**
 * Registra um gol durante a partida:
 * - 'top' (Gol Norte) = gol do time da casa (atleta do jogador)
 * - 'bottom' (Gol Sul) = gol do time visitante
 */
export function registerMatchGoal(
  state: MatchRulesState,
  goalNetSide: 'top' | 'bottom',
): TeamSide | null {
  if (state.phase !== 'playing') return null;

  const scoringTeam: TeamSide = goalNetSide === 'top' ? 'home' : 'away';
  if (scoringTeam === 'home') {
    state.homeScore += 1;
  } else {
    state.awayScore += 1;
  }

  state.lastGoalSide = scoringTeam;
  state.kickoffTeam = scoringTeam === 'home' ? 'away' : 'home';
  state.phase = 'goal_scored';
  state.phaseTimer = MATCH_RULES_CONSTANTS.GOAL_CELEBRATION_SECONDS;
  return scoringTeam;
}

/**
 * Entra em estado de bola parada (lateral, escanteio ou tiro de meta),
 * pausando o relógio da partida até a cobrança ser executada.
 */
export function enterSetPiecePhase(state: MatchRulesState): boolean {
  if (state.phase !== 'playing') return false;
  state.phase = 'set_piece';
  return true;
}

/**
 * Retoma a partida imediatamente após a execução da bola parada.
 */
export function resumeFromSetPiece(state: MatchRulesState): boolean {
  if (state.phase !== 'set_piece') return false;
  state.phase = 'playing';
  return true;
}

/**
 * Inicia o 2º tempo a partir do intervalo.
 */
export function startSecondHalf(state: MatchRulesState): boolean {
  if (state.phase !== 'halftime') return false;
  state.half = 2;
  state.halfElapsedSeconds = 0;
  state.displayMinute = 45;
  state.kickoffTeam = 'away';
  state.phase = 'kickoff';
  state.phaseTimer = MATCH_RULES_CONSTANTS.KICKOFF_HOLD_SECONDS;
  state.lastGoalSide = null;
  return true;
}

/**
 * Avança o relógio e as transições de fase da partida (passo determinístico em segundos).
 */
export function stepMatchRules(
  state: MatchRulesState,
  dt: number,
): MatchRulesEvent[] {
  const events: MatchRulesEvent[] = [];

  if (state.phase === 'kickoff') {
    state.phaseTimer -= dt;
    if (state.phaseTimer <= 0) {
      state.phaseTimer = 0;
      state.phase = 'playing';
      events.push({ type: 'kickoff_start', half: state.half });
    }
    return events;
  }

  if (state.phase === 'goal_scored') {
    state.phaseTimer -= dt;
    if (state.phaseTimer <= 0) {
      state.phaseTimer = MATCH_RULES_CONSTANTS.KICKOFF_HOLD_SECONDS;
      state.phase = 'kickoff';
      events.push({ type: 'reset_kickoff', kickoffTeam: state.kickoffTeam });
    }
    return events;
  }

  if (state.phase === 'playing') {
    const duration = state.halfDurationSeconds ?? MATCH_RULES_CONSTANTS.HALF_DURATION_SECONDS;
    state.halfElapsedSeconds += dt;
    state.displayMinute = computeDisplayMinute(state.half, state.halfElapsedSeconds, duration);

    if (state.halfElapsedSeconds >= duration) {
      state.halfElapsedSeconds = duration;
      if (state.half === 1) {
        state.displayMinute = 45;
        state.phase = 'halftime';
        events.push({ type: 'halftime' });
      } else {
        state.displayMinute = 90;
        state.phase = 'fulltime';
        events.push({ type: 'fulltime' });
      }
    }
  }

  return events;
}
