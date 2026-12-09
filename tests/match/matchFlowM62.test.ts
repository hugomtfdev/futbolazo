import { describe, expect, it } from 'vitest';
import { PITCH } from '@/engine/match/pitch';
import { MATCH_RULES_CONSTANTS } from '@/engine/match/matchRules';
import {
  IDLE_MATCH_INPUT,
  MatchSimulation,
} from '@/engine/match/matchSimulation';
import {
  createFoulDecision,
  enforceSetPiecePlayerConstraints,
  isInsideTeamPenaltyArea,
  isRecklessTackleFoul,
  SET_PIECE_CONSTANTS,
} from '@/engine/match/setPieces';

describe('M6.2 (G5) — Kickoff autêntico, faltas com barreira e pênaltis em partida', () => {
  it('organiza kickoff autêntico para home e away mantendo defensores fora do círculo central (9.15m)', () => {
    const sim = new MatchSimulation({ mode: 'human' });
    expect(sim.rules.phase).toBe('kickoff');
    expect(sim.rules.kickoffTeam).toBe('home');

    // Usuário na bola, apoio LS no círculo e todos os adversários fora dos 9.15m no campo Norte
    expect(Math.hypot(sim.player.x - PITCH.centerX, sim.player.y - PITCH.centerY)).toBeLessThan(1.4);
    for (const actor of sim.fieldActors) {
      if (actor.team === 'away') {
        expect(actor.y).toBeLessThan(PITCH.centerY);
        const d = Math.hypot(actor.x - PITCH.centerX, actor.y - PITCH.centerY);
        expect(d).toBeGreaterThan(PITCH.centerCircleRadius);
      }
    }

    // No apito de kickoff da casa, o usuário ganha posse limpa imediata
    const dt = 1 / 60;
    let sawKickoffStart = false;
    for (let i = 0; i < 65; i++) {
      const evts = sim.step(dt);
      if (evts.some((e) => e.type === 'kickoff_start')) {
        sawKickoffStart = true;
        break;
      }
    }
    expect(sawKickoffStart).toBe(true);
    expect(sim.rules.phase).toBe('playing');
    expect(sim.player.hasBall).toBe(true);

    // Agora testa kickoff do time visitante (ex.: 2º tempo)
    sim.rules.phase = 'halftime';
    expect(sim.continueSecondHalf()).toBe(true);
    expect(sim.rules.kickoffTeam).toBe('away');

    // Usuário e todos os atletas da casa ficam fora do círculo central no campo Sul
    const userDist = Math.hypot(sim.player.x - PITCH.centerX, sim.player.y - PITCH.centerY);
    expect(userDist).toBeGreaterThan(PITCH.centerCircleRadius);
    expect(sim.player.y).toBeGreaterThan(PITCH.centerY);

    for (const actor of sim.fieldActors) {
      if (actor.team === 'home') {
        const d = Math.hypot(actor.x - PITCH.centerX, actor.y - PITCH.centerY);
        expect(d).toBeGreaterThan(PITCH.centerCircleRadius);
        expect(actor.y).toBeGreaterThan(PITCH.centerY);
      }
    }

    // No apito de kickoff visitante, o cobrador away-RS executa o passe curto oficial
    let awayKickoffPass = false;
    for (let i = 0; i < 65; i++) {
      const evts = sim.step(dt);
      if (evts.some((e) => e.type === 'kick' && e.team === 'away' && e.kind === 'pass')) {
        awayKickoffPass = true;
        break;
      }
    }
    expect(awayKickoffPass).toBe(true);
    expect(Math.hypot(sim.ball.vx, sim.ball.vy)).toBeGreaterThan(5);
  });

  it('distingue desarme limpo na bola de falta imprudente e converte infrações na área em pênalti', () => {
    // Carrinho que pega o adversário longe da bola -> falta severa
    const badSlide = isRecklessTackleFoul({
      tackler: { x: 30, y: 40 },
      victim: { x: 30.8, y: 40, facing: 0 },
      ball: { x: 32.1, y: 40 },
      tackleKind: 'slide',
      victimShielding: false,
      tackleDir: { x: 1, y: 0 },
    });
    expect(badSlide.foul).toBe(true);
    expect(badSlide.severe).toBe(true);

    // Desarme frontal limpo chegando primeiro na bola -> não é falta
    const cleanTackle = isRecklessTackleFoul({
      tackler: { x: 30, y: 40 },
      victim: { x: 31.1, y: 40, facing: Math.PI },
      ball: { x: 30.4, y: 40 },
      tackleKind: 'stand',
      victimShielding: false,
    });
    expect(cleanTackle.foul).toBe(false);

    // Fora da área -> free_kick; dentro da área defensiva -> penalty na marca oficial (11m)
    expect(isInsideTeamPenaltyArea({ x: 34, y: 12 }, 'away')).toBe(true);
    expect(isInsideTeamPenaltyArea({ x: 34, y: 22 }, 'away')).toBe(false);

    const fk = createFoulDecision('away', { x: 30, y: 24 });
    expect(fk.kind).toBe('free_kick');
    expect(fk.team).toBe('home');
    expect(fk.spot).toEqual({ x: 30, y: 24 });

    const homePen = createFoulDecision('away', { x: 31, y: 12 });
    expect(homePen.kind).toBe('penalty');
    expect(homePen.team).toBe('home');
    expect(homePen.spot).toEqual({ x: PITCH.centerX, y: PITCH.penaltySpotDistance });

    const awayPen = createFoulDecision('home', { x: 38, y: PITCH.height - 10 });
    expect(awayPen.kind).toBe('penalty');
    expect(awayPen.team).toBe('away');
    expect(awayPen.spot).toEqual({
      x: PITCH.centerX,
      y: PITCH.height - PITCH.penaltySpotDistance,
    });
  });

  it('arma barreira real a 9.15m em falta ofensiva e permite cobrança direta do usuário com curva', () => {
    const sim = new MatchSimulation({ mode: 'human' });
    // Avança para playing
    for (let i = 0; i < 65; i++) sim.step(1 / 60);
    expect(sim.rules.phase).toBe('playing');

    const foulEvents = sim.awardFoul('away', { x: 32, y: 23 }, false, true);
    expect(foulEvents.some((e) => e.type === 'foul' && e.kind === 'free_kick')).toBe(true);
    expect(sim.rules.phase).toBe('set_piece');
    expect(sim.activeSetPiece?.kind).toBe('free_kick');
    expect(sim.activeSetPiece?.userIsTaker).toBe(true);
    expect(sim.activeSetPiece?.isDirectFreeKick).toBe(true);

    const wallIds = sim.activeSetPiece?.wallActorIds ?? [];
    expect(wallIds.length).toBeGreaterThanOrEqual(2);
    expect(wallIds.length).toBeLessThanOrEqual(4);

    // Todos os defensores da barreira posicionados próximos de 9.15m da bola entre a falta e o gol
    for (const id of wallIds) {
      const def = sim.fieldActors.find((a) => a.id === id)!;
      expect(def.team).toBe('away');
      const d = Math.hypot(def.x - 32, def.y - 23);
      expect(d).toBeGreaterThan(8.2);
      expect(d).toBeLessThan(10.5);
      expect(def.y).toBeLessThan(23);
    }

    // Usuário carrega chute por 0.45s e solta com curva
    const aimGoal = { x: PITCH.centerX + 2.8, y: 0 };
    for (let i = 0; i < 27; i++) {
      sim.step(1 / 60, {
        ...IDLE_MATCH_INPUT,
        aimWorld: aimGoal,
        chargingShot: true,
        curveSetting: -0.6,
      });
    }
    const execEvents = sim.step(1 / 60, {
      ...IDLE_MATCH_INPUT,
      aimWorld: aimGoal,
      releaseShot: true,
      curveSetting: -0.6,
      shotStyle: 'normal',
    });

    expect(execEvents.some((e) => e.type === 'set_piece_execute' && e.kind === 'free_kick')).toBe(true);
    expect(sim.rules.phase).toBe('playing');
    expect(sim.activeSetPiece).toBeNull();
    expect(sim.ball.vy).toBeLessThan(-14); // chutado em direção ao Gol Norte
    expect(Math.abs(sim.ball.spin)).toBeGreaterThan(0.2);
  });

  it('configura pênalti a favor (usuário cobrador) e contra (IA cobradora) respeitando área e arco de 9.65m', () => {
    const sim = new MatchSimulation({ mode: 'human' });
    for (let i = 0; i < 65; i++) sim.step(1 / 60);

    // 1. Pênalti a favor da casa (usuário cobra)
    const homePenEvts = sim.awardFoul('away', { x: 35, y: 11 }, true, true);
    expect(homePenEvts.some((e) => e.type === 'foul' && e.kind === 'penalty')).toBe(true);
    expect(sim.activeSetPiece?.kind).toBe('penalty');
    expect(sim.activeSetPiece?.userIsTaker).toBe(true);
    expect(sim.ball.x).toBe(PITCH.centerX);
    expect(sim.ball.y).toBe(PITCH.penaltySpotDistance);

    // Nenhum outro atleta de linha pode estar dentro da grande área Norte ou do arco
    for (const actor of sim.fieldActors) {
      expect(actor.y).toBeGreaterThanOrEqual(PITCH.penaltyAreaDepth);
      const d = Math.hypot(actor.x - sim.ball.x, actor.y - sim.ball.y);
      expect(d).toBeGreaterThanOrEqual(SET_PIECE_CONSTANTS.PENALTY_ARC_CLEARANCE - 0.1);
    }

    // Usuário bate o pênalti no canto esquerdo
    for (let i = 0; i < 20; i++) {
      sim.step(1 / 60, {
        ...IDLE_MATCH_INPUT,
        aimWorld: { x: PITCH.topGoal.leftX + 0.9, y: 0 },
        chargingShot: true,
      });
    }
    const shotEvts = sim.step(1 / 60, {
      ...IDLE_MATCH_INPUT,
      aimWorld: { x: PITCH.topGoal.leftX + 0.9, y: 0 },
      releaseShot: true,
      shotStyle: 'low',
    });
    expect(shotEvts.some((e) => e.type === 'set_piece_execute' && e.kind === 'penalty')).toBe(true);
    expect(sim.rules.phase).toBe('playing');
    expect(sim.ball.vy).toBeLessThan(-15);

    // 2. Pênalti contra a casa (IA adversária cobra)
    sim.foulCooldown = 0;
    const awayPenEvts = sim.awardFoul('home', { x: 33, y: PITCH.height - 9 }, true, false);
    expect(awayPenEvts.some((e) => e.type === 'foul' && e.kind === 'penalty')).toBe(true);
    expect(sim.activeSetPiece?.kind).toBe('penalty');
    expect(sim.activeSetPiece?.team).toBe('away');
    expect(sim.activeSetPiece?.userIsTaker).toBe(false);

    // Tentativa do usuário de invadir a área Sul durante o pênalti é bloqueada
    sim.player.x = PITCH.centerX;
    sim.player.y = PITCH.height - 12;
    enforceSetPiecePlayerConstraints(sim.activeSetPiece!, sim.player);
    expect(sim.player.y).toBeLessThanOrEqual(PITCH.height - PITCH.penaltyAreaDepth - 1.19);

    // IA executa a cobrança automaticamente após PENALTY_AI_DURATION
    let executed = false;
    const stepsNeeded = Math.ceil((SET_PIECE_CONSTANTS.PENALTY_AI_DURATION + 0.2) * 60);
    for (let i = 0; i < stepsNeeded; i++) {
      const evts = sim.step(1 / 60);
      if (evts.some((e) => e.type === 'set_piece_execute' && e.kind === 'penalty')) {
        executed = true;
        break;
      }
    }
    expect(executed).toBe(true);
    expect(sim.rules.phase).toBe('playing');
    expect(sim.ball.vy).toBeGreaterThan(15); // chutado em direção ao Gol Sul
  });

  it('mantém a simulação headless IA vs IA estável até o apito final com o novo fluxo M6.2', () => {
    const sim = new MatchSimulation({
      mode: 'ai_vs_ai',
      seed: 42,
      halfDurationSeconds: 20,
    });
    const maxSteps = Math.ceil((20 * 2 + MATCH_RULES_CONSTANTS.KICKOFF_HOLD_SECONDS * 4 + 30) * 60);
    let halftimeReached = false;
    for (let i = 0; i < maxSteps; i++) {
      sim.step(1 / 60);
      if (sim.rules.phase === 'halftime') {
        halftimeReached = true;
        sim.continueSecondHalf();
      } else if (sim.rules.phase === 'fulltime') {
        break;
      }
    }
    expect(halftimeReached).toBe(true);
    expect(sim.rules.phase).toBe('fulltime');
  });
});
