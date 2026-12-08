import { describe, expect, it } from 'vitest';
import {
  computeDisplayMinute,
  createMatchRulesState,
  enterSetPiecePhase,
  MATCH_RULES_CONSTANTS,
  registerMatchGoal,
  resumeFromSetPiece,
  startSecondHalf,
  stepMatchRules,
} from '@/engine/match/matchRules';

describe('match clock, score, and phase state machine (Sprint 2.1)', () => {
  it('scales 90 real seconds per half to 0-45 and 45-90 match minutes', () => {
    expect(computeDisplayMinute(1, 0)).toBe(0);
    expect(computeDisplayMinute(1, 45)).toBe(22);
    expect(computeDisplayMinute(1, 90)).toBe(45);
    expect(computeDisplayMinute(2, 0)).toBe(45);
    expect(computeDisplayMinute(2, 45)).toBe(67);
    expect(computeDisplayMinute(2, 90)).toBe(90);
  });

  it('transitions from kickoff -> playing -> halftime -> second half -> fulltime', () => {
    const rules = createMatchRulesState();
    expect(rules.phase).toBe('kickoff');
    expect(rules.half).toBe(1);

    // Finaliza pausa do kickoff inicial
    const kickoffEvents = stepMatchRules(rules, MATCH_RULES_CONSTANTS.KICKOFF_HOLD_SECONDS + 0.05);
    expect(rules.phase).toBe('playing');
    expect(kickoffEvents.some((e) => e.type === 'kickoff_start')).toBe(true);

    // Avança os 90 segundos reais do 1º tempo
    const htEvents = stepMatchRules(rules, MATCH_RULES_CONSTANTS.HALF_DURATION_SECONDS);
    expect(rules.phase).toBe('halftime');
    expect(rules.displayMinute).toBe(45);
    expect(htEvents.some((e) => e.type === 'halftime')).toBe(true);

    // Inicia 2º tempo
    expect(startSecondHalf(rules)).toBe(true);
    expect(rules.half).toBe(2);
    expect(rules.phase).toBe('kickoff');
    expect(rules.displayMinute).toBe(45);

    stepMatchRules(rules, MATCH_RULES_CONSTANTS.KICKOFF_HOLD_SECONDS + 0.05);
    expect(rules.phase).toBe('playing');

    const ftEvents = stepMatchRules(rules, MATCH_RULES_CONSTANTS.HALF_DURATION_SECONDS);
    expect(rules.phase).toBe('fulltime');
    expect(rules.displayMinute).toBe(90);
    expect(ftEvents.some((e) => e.type === 'fulltime')).toBe(true);
  });

  it('scores goals on top (home) and bottom (away) nets and resets to kickoff after celebration', () => {
    const rules = createMatchRulesState();
    stepMatchRules(rules, MATCH_RULES_CONSTANTS.KICKOFF_HOLD_SECONDS + 0.05);

    const scorer1 = registerMatchGoal(rules, 'top');
    expect(scorer1).toBe('home');
    expect(rules.homeScore).toBe(1);
    expect(rules.awayScore).toBe(0);
    expect(rules.phase).toBe('goal_scored');
    expect(rules.kickoffTeam).toBe('away');

    // Ignora gol duplicado durante comemoração
    expect(registerMatchGoal(rules, 'top')).toBeNull();
    expect(rules.homeScore).toBe(1);

    // Após comemoração, volta para kickoff
    const resetEvents = stepMatchRules(
      rules,
      MATCH_RULES_CONSTANTS.GOAL_CELEBRATION_SECONDS + 0.05,
    );
    expect(rules.phase).toBe('kickoff');
    expect(resetEvents.some((e) => e.type === 'reset_kickoff')).toBe(true);

    // Libera e registra gol adversário no gol Sul
    stepMatchRules(rules, MATCH_RULES_CONSTANTS.KICKOFF_HOLD_SECONDS + 0.05);
    const scorer2 = registerMatchGoal(rules, 'bottom');
    expect(scorer2).toBe('away');
    expect(rules.awayScore).toBe(1);
    expect(rules.kickoffTeam).toBe('home');
  });

  it('pauses the match clock during set_piece and resumes cleanly', () => {
    const rules = createMatchRulesState();
    stepMatchRules(rules, MATCH_RULES_CONSTANTS.KICKOFF_HOLD_SECONDS + 0.05);
    stepMatchRules(rules, 10);
    const elapsedBefore = rules.halfElapsedSeconds;

    expect(enterSetPiecePhase(rules)).toBe(true);
    expect(rules.phase).toBe('set_piece');

    // Relógio não avança durante a preparação da bola parada
    stepMatchRules(rules, 3.5);
    expect(rules.halfElapsedSeconds).toBe(elapsedBefore);

    expect(resumeFromSetPiece(rules)).toBe(true);
    expect(rules.phase).toBe('playing');

    stepMatchRules(rules, 2);
    expect(rules.halfElapsedSeconds).toBeCloseTo(elapsedBefore + 2, 3);
  });
});
