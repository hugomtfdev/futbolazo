import { describe, expect, it } from 'vitest';
import { PITCH } from '@/engine/match/pitch';
import { createBall } from '@/engine/physics/ball';
import { createPlayer } from '@/engine/match/player';
import { createGoalkeeper } from '@/engine/ai/goalkeeper';
import { createMatchFieldActors } from '@/engine/ai/formations';
import {
  createSetPieceSetup,
  detectOutOfBounds,
  enforceSetPiecePlayerConstraints,
  executeSetPieceDelivery,
  SET_PIECE_CONSTANTS,
} from '@/engine/match/setPieces';

describe('set pieces & pitch out-of-bounds rules (Sprint 2.4)', () => {
  it('returns null when ball is inside the pitch or already inside a goal net', () => {
    const insideBall = createBall(PITCH.centerX, PITCH.centerY);
    expect(detectOutOfBounds(insideBall, 'home')).toBeNull();

    // Em cima da linha de cal ainda está em jogo (regra FIFA: bola inteira precisa sair)
    const onLineBall = createBall(0, 40);
    expect(detectOutOfBounds(onLineBall, 'home')).toBeNull();

    const goalBall = createBall(PITCH.centerX, -1.2);
    goalBall.inGoal = 'top';
    expect(detectOutOfBounds(goalBall, 'home')).toBeNull();
  });

  it('awards throw-ins to the opposite team on left and right touchlines', () => {
    const leftOut = createBall(-0.5, 48);
    const leftDecision = detectOutOfBounds(leftOut, 'home');
    expect(leftDecision).not.toBeNull();
    expect(leftDecision?.kind).toBe('throw_in');
    expect(leftDecision?.team).toBe('away');
    expect(leftDecision?.side).toBe('left');
    expect(leftDecision?.spot.x).toBe(0);
    expect(leftDecision?.spot.y).toBe(48);

    // Clampa Y perto da bandeirinha para não sobrepor o escanteio
    const rightOutNearCorner = createBall(PITCH.width + 0.6, 0.4);
    const rightDecision = detectOutOfBounds(rightOutNearCorner, 'away');
    expect(rightDecision?.kind).toBe('throw_in');
    expect(rightDecision?.team).toBe('home');
    expect(rightDecision?.side).toBe('right');
    expect(rightDecision?.spot.x).toBe(PITCH.width);
    expect(rightDecision?.spot.y).toBe(SET_PIECE_CONSTANTS.THROW_IN_MARGIN_Y);
  });

  it('distinguishes corners vs goal kicks on North and South goal lines by last touch', () => {
    // Fundo Norte (gol visitante): último toque visitante -> escanteio da casa
    const northAwayTouch = createBall(12, -0.6);
    const homeCorner = detectOutOfBounds(northAwayTouch, 'away');
    expect(homeCorner?.kind).toBe('corner');
    expect(homeCorner?.team).toBe('home');
    expect(homeCorner?.side).toBe('left');
    expect(homeCorner?.spot.x).toBeCloseTo(SET_PIECE_CONSTANTS.CORNER_INSET, 2);
    expect(homeCorner?.spot.y).toBeCloseTo(SET_PIECE_CONSTANTS.CORNER_INSET, 2);

    // Fundo Norte: último toque da casa -> tiro de meta visitante
    const northHomeTouch = createBall(52, -0.6);
    const awayGoalKick = detectOutOfBounds(northHomeTouch, 'home');
    expect(awayGoalKick?.kind).toBe('goal_kick');
    expect(awayGoalKick?.team).toBe('away');
    expect(awayGoalKick?.side).toBe('right');
    expect(awayGoalKick?.spot.y).toBeCloseTo(SET_PIECE_CONSTANTS.GOAL_KICK_Y_OFFSET, 2);

    // Fundo Sul (gol da casa): último toque da casa -> escanteio visitante
    const southHomeTouch = createBall(58, PITCH.height + 0.6);
    const awayCorner = detectOutOfBounds(southHomeTouch, 'home');
    expect(awayCorner?.kind).toBe('corner');
    expect(awayCorner?.team).toBe('away');
    expect(awayCorner?.side).toBe('right');

    // Fundo Sul: último toque visitante -> tiro de meta da casa
    const southAwayTouch = createBall(16, PITCH.height + 0.6);
    const homeGoalKick = detectOutOfBounds(southAwayTouch, 'away');
    expect(homeGoalKick?.kind).toBe('goal_kick');
    expect(homeGoalKick?.team).toBe('home');
    expect(homeGoalKick?.side).toBe('left');
    expect(homeGoalKick?.spot.y).toBeCloseTo(
      PITCH.height - SET_PIECE_CONSTANTS.GOAL_KICK_Y_OFFSET,
      2,
    );
  });

  it('sets up and delivers a home throw-in inward toward the requesting user', () => {
    const actors = createMatchFieldActors();
    const player = createPlayer(11, 44);
    const awayGk = createGoalkeeper('top');
    const homeGk = createGoalkeeper('bottom');
    const ball = createBall(-0.5, 48);

    const decision = detectOutOfBounds(ball, 'away')!;
    const setup = createSetPieceSetup(decision, actors, player, awayGk, homeGk, ball);

    expect(setup.kind).toBe('throw_in');
    expect(setup.team).toBe('home');
    expect(setup.takerActorId).not.toBeNull();
    expect(ball.x).toBe(0);
    expect(ball.z).toBeGreaterThan(0.5);

    const delivery = executeSetPieceDelivery(
      setup,
      actors,
      player,
      awayGk,
      homeGk,
      ball,
      true,
    );

    expect(delivery.targetedUser).toBe(true);
    expect(ball.vx).toBeGreaterThan(3); // lançado para dentro do campo (+X)
    expect(ball.vz).toBeGreaterThan(1.5); // arremesso com parábola
    expect(detectOutOfBounds(ball, 'home')).toBeNull();
  });

  it('sets up a home corner with attacking box presence and delivers a curved cross', () => {
    const actors = createMatchFieldActors();
    const player = createPlayer(PITCH.centerX, 60); // longe da área
    const awayGk = createGoalkeeper('top');
    const homeGk = createGoalkeeper('bottom');
    const ball = createBall(62, -0.6);

    const decision = detectOutOfBounds(ball, 'away')!;
    const setup = createSetPieceSetup(decision, actors, player, awayGk, homeGk, ball);

    expect(setup.kind).toBe('corner');
    expect(setup.team).toBe('home');
    // Usuário é aproximado para disputar o escanteio na área ofensiva
    expect(player.y).toBeLessThan(20);

    const delivery = executeSetPieceDelivery(
      setup,
      actors,
      player,
      awayGk,
      homeGk,
      ball,
      true,
    );

    expect(delivery.kind).toBe('corner');
    expect(delivery.targetedUser).toBe(true);
    expect(ball.vx).toBeLessThan(-5); // cruzado da direita para o miolo da área
    expect(ball.vy).toBeGreaterThan(1); // entrando na área (+Y)
    expect(ball.vz).toBeGreaterThan(4); // bola alta na área
    expect(Math.abs(ball.spin)).toBeGreaterThan(0.2); // efeito fechado
  });

  it('sets up an away goal kick, keeps user outside penalty box, and launches clearance upfield', () => {
    const actors = createMatchFieldActors();
    const player = createPlayer(PITCH.centerX, 8); // dentro da grande área adversária
    const awayGk = createGoalkeeper('top');
    const homeGk = createGoalkeeper('bottom');
    const ball = createBall(25, -0.7);

    const decision = detectOutOfBounds(ball, 'home')!;
    const setup = createSetPieceSetup(decision, actors, player, awayGk, homeGk, ball);

    expect(setup.kind).toBe('goal_kick');
    expect(setup.team).toBe('away');
    expect(setup.takerIsGoalkeeper).toBe(true);
    expect(player.y).toBeGreaterThan(PITCH.penaltyAreaDepth);

    // Tentativa de invadir a área durante a preparação é bloqueada
    player.y = 10;
    enforceSetPiecePlayerConstraints(setup, player);
    expect(player.y).toBeGreaterThanOrEqual(PITCH.penaltyAreaDepth + 2.5);

    const delivery = executeSetPieceDelivery(
      setup,
      actors,
      player,
      awayGk,
      homeGk,
      ball,
      false,
    );

    expect(delivery.kind).toBe('goal_kick');
    expect(ball.vy).toBeGreaterThan(12); // chutão em direção ao campo Sul
    expect(ball.vz).toBeGreaterThan(5);
    expect(awayGk.saveCooldown).toBeGreaterThan(0);
  });
});
