import { describe, expect, it } from 'vitest';
import { PITCH } from '@/engine/match/pitch';
import { createBall, kickBall, stepBallPhysics } from '@/engine/physics/ball';
import {
  computeBisectorPosition,
  createGoalkeeper,
  distanceToGoalkeeperHitbox,
  enforceGoalkeeperPossessionBubble,
  findClaimableCrossPoint,
  GK_CONSTANTS,
  predictBallAtLine,
  resolveGoalkeeperAnim,
  stepGoalkeeper,
  triggerGoalkeeperActionAnim,
} from '@/engine/ai/goalkeeper';
import { createPlayer, stepPlayer } from '@/engine/match/player';

describe('goalkeeper AI 2.0 (Sprint 2.6 — G4)', () => {
  it('predicts curved ball trajectory with Magnus spin and rejects shots flying way over the crossbar', () => {
    const straightBall = createBall(PITCH.centerX, 20);
    kickBall(straightBall, { direction: { x: 0, y: -1 }, speed: 25, loft: 3.4, spin: 0 });

    const curvedBall = createBall(PITCH.centerX, 20);
    kickBall(curvedBall, { direction: { x: 0, y: -1 }, speed: 25, loft: 3.4, spin: 0.9 });

    const predStraight = predictBallAtLine(straightBall, GK_CONSTANTS.BASE_Y, true);
    const predCurved = predictBallAtLine(curvedBall, GK_CONSTANTS.BASE_Y, true);

    expect(predStraight).not.toBeNull();
    expect(predCurved).not.toBeNull();
    expect(predCurved!.x).toBeGreaterThan(predStraight!.x + 1.0);
    expect(predStraight!.onTarget).toBe(true);

    // Chute muito alto por cima do travessão -> onTarget = false e goleiro não mergulha à toa
    const skyBall = createBall(PITCH.centerX - 2.2, 16);
    kickBall(skyBall, { direction: { x: 0, y: -1 }, speed: 22, loft: 11.5, spin: 0 });
    const predSky = predictBallAtLine(skyBall, GK_CONSTANTS.BASE_Y, true);
    expect(predSky).not.toBeNull();
    expect(predSky!.z).toBeGreaterThan(PITCH.goalHeight + 1.0);
    expect(predSky!.onTarget).toBe(false);

    const gk = createGoalkeeper('top');
    stepGoalkeeper(gk, skyBall, 1 / 60);
    expect(gk.diving).toBe(false);
  });

  it('uses an asymmetric dive capsule extending toward outstretched hands', () => {
    const gk = createGoalkeeper('top');
    gk.diving = true;
    gk.diveDirX = 1; // mergulhando para a direita (+X)

    // Bola na ponta das mãos estendidas (+1.35m) -> dentro da cápsula
    const handSide = distanceToGoalkeeperHitbox(gk, { x: gk.x + 1.35, y: gk.y });
    expect(handSide.fromHands).toBe(true);
    expect(handSide.dist).toBeLessThanOrEqual(handSide.maxReachRadius + 0.24);

    // Bola na mesma distância atrás dos pés (-1.35m) -> fora da cápsula
    const footSide = distanceToGoalkeeperHitbox(gk, { x: gk.x - 1.35, y: gk.y });
    expect(footSide.dist).toBeGreaterThan(footSide.maxReachRadius + 0.24);
  });

  it('catches manageable shots when catch/distribution is enabled and parries rockets laterally', () => {
    // 1. Chute moderado -> encaixe seguro
    const gkCatch = createGoalkeeper('top');
    const softShot = createBall(PITCH.centerX, 10);
    kickBall(softShot, { direction: { x: 0, y: -1 }, speed: 12, loft: 0.6, spin: 0 });

    let catchKind: 'catch' | 'parry' | null = null;
    for (let i = 0; i < 60; i++) {
      stepBallPhysics(softShot, 1 / 60);
      const res = stepGoalkeeper(gkCatch, softShot, 1 / 60, {
        allowCatchAndDistribute: true,
      });
      if (res.saved) {
        catchKind = res.saveKind;
        break;
      }
    }
    expect(catchKind).toBe('catch');
    expect(gkCatch.hasBall).toBe(true);
    expect(softShot.vx).toBe(0);
    expect(softShot.vy).toBe(0);

    // 2. Chute foguete -> espalmada lateral consciente
    const gkParry = createGoalkeeper('top');
    const rocketShot = createBall(PITCH.centerX + 0.4, 12);
    kickBall(rocketShot, { direction: { x: 0, y: -1 }, speed: 31, loft: 1.5, spin: 0 });

    let parryKind: 'catch' | 'parry' | null = null;
    for (let i = 0; i < 60; i++) {
      stepBallPhysics(rocketShot, 1 / 60);
      const res = stepGoalkeeper(gkParry, rocketShot, 1 / 60, {
        allowCatchAndDistribute: true,
      });
      if (res.saved) {
        parryKind = res.saveKind;
        break;
      }
    }
    expect(parryKind).toBe('parry');
    expect(gkParry.hasBall).toBe(false);
    expect(Math.abs(rocketShot.vx)).toBeGreaterThan(4.5); // espalmada lateral
    expect(rocketShot.vy).toBeGreaterThan(3.0);
  });

  it('holds the caught ball and executes live distribution toward an open teammate or requesting user', () => {
    const homeGk = createGoalkeeper('bottom');
    homeGk.hasBall = true;
    homeGk.holdTimer = 0;
    const ball = createBall(homeGk.x, homeGk.y);

    let distributed = false;
    for (let i = 0; i < 40; i++) {
      const res = stepGoalkeeper(homeGk, ball, 1 / 60, {
        allies: [{ x: 16, y: 80 }],
        opponents: [{ x: 50, y: 60 }],
        userPos: { x: 34, y: 62 },
        userRequestedPass: true,
        allowCatchAndDistribute: true,
      });
      if (res.distributed) {
        distributed = true;
        break;
      }
    }

    expect(distributed).toBe(true);
    expect(homeGk.hasBall).toBe(false);
    expect(ball.vy).toBeLessThan(-12); // lançamento em direção ao ataque Norte
    expect(homeGk.saveCooldown).toBeGreaterThan(0);
  });

  it('rushes out as a sweeper keeper in 1v1 situations when no defender covers the attacker', () => {
    const awayGk = createGoalkeeper('top');
    const ball = createBall(PITCH.centerX + 2, 13.5);

    for (let i = 0; i < 45; i++) {
      stepGoalkeeper(awayGk, ball, 1 / 60, {
        allies: [{ x: 52, y: 30 }], // zagueiro longe, sem cobertura
        opponents: [{ x: PITCH.centerX + 2, y: 14 }],
        opponentCarrierPos: { x: PITCH.centerX + 2, y: 14 },
        allowCatchAndDistribute: true,
      });
    }

    expect(awayGk.sweeperActive).toBe(true);
    expect(awayGk.y).toBeGreaterThan(GK_CONSTANTS.MAX_Y); // saiu além do posicionamento padrão de linha
  });

  it('catches a slow loose ball in the box once without looping repeated parry saves', () => {
    const gk = createGoalkeeper('top');
    const looseBall = createBall(PITCH.centerX, 8);
    looseBall.vy = -1.5;

    let saveCount = 0;
    let caught = false;
    let distributed = false;

    for (let i = 0; i < 160; i++) {
      if (!gk.hasBall) {
        stepBallPhysics(looseBall, 1 / 60);
      }
      const res = stepGoalkeeper(gk, looseBall, 1 / 60, {
        allies: [{ x: 18, y: 36 }],
        allowCatchAndDistribute: true,
      });
      if (res.saved) {
        saveCount += 1;
        if (res.saveKind === 'catch') caught = true;
      }
      if (res.distributed) {
        distributed = true;
        break;
      }
    }

    expect(caught).toBe(true);
    expect(distributed).toBe(true);
    expect(saveCount).toBe(1); // zero loop de "DEFENDEU!" repetido
  });

  it('closes down a stationary attacker in the box to take the ball and retreats smoothly without teleporting', () => {
    const gk = createGoalkeeper('top');
    const ball = createBall(PITCH.centerX + 1.2, 6.8); // atacante parado na frente do goleiro

    let tookBall = false;
    for (let i = 0; i < 90; i++) {
      const res = stepGoalkeeper(gk, ball, 1 / 60, {
        opponentCarrierPos: { x: PITCH.centerX + 1.2, y: 7.4 },
        allowCatchAndDistribute: true,
      });
      if (res.saved) {
        tookBall = true;
        break;
      }
    }
    expect(tookBall).toBe(true);
    expect(gk.hasBall).toBe(true);

    // Simula fim do sweeper avançado: goleiro deve recuar suavemente sem teleporte
    const advancedGk = createGoalkeeper('top');
    advancedGk.y = 12.5;
    advancedGk.sweeperActive = true;
    const farBall = createBall(PITCH.centerX, 60);
    const prevY = advancedGk.y;

    stepGoalkeeper(advancedGk, farBall, 1 / 60, {
      opponentCarrierPos: null,
      allowCatchAndDistribute: true,
    });

    expect(Math.abs(advancedGk.y - prevY)).toBeLessThan(0.25);
  });

  it('protects the goalkeeper possession bubble and prevents attackers from kicking the ball out of GK hands', () => {
    const gk = createGoalkeeper('top');
    gk.hasBall = true;
    const ball = createBall(gk.x, gk.y + 0.42);
    const attacker = createPlayer(gk.x, gk.y + 1.1);
    attacker.isCharging = true;
    attacker.chargeTime = 0.5;

    // Tentativa de chutar com blockBallControl = true (goleiro segurando a bola) é totalmente bloqueada
    const kickRes = stepPlayer(
      attacker,
      ball,
      {
        moveX: 0,
        moveY: -1,
        sprint: true,
        aimWorld: { x: PITCH.centerX, y: 0 },
        chargingShot: false,
        releaseShot: true,
        quickPass: true,
        curveSetting: 0,
      },
      1 / 60,
      true,
    );

    expect(kickRes.kicked).toBe(false);
    expect(attacker.hasBall).toBe(false);
    expect(attacker.isCharging).toBe(false);
    expect(attacker.bufferedAction).toBeNull();

    // Aura de proteção empurra o atacante para fora do raio de respeito (Regra 12 FIFA)
    enforceGoalkeeperPossessionBubble(gk, attacker);
    const dist = Math.hypot(attacker.x - gk.x, attacker.y - gk.y);
    expect(dist).toBeGreaterThanOrEqual(GK_CONSTANTS.POSSESSION_BUBBLE_RADIUS - 0.01);
  });

  it('resolves M3 goalkeeper animations: run_forward on sweeper rush, catch, smother, throw, and drop_kick', () => {
    const gk = createGoalkeeper('top');
    gk.sweeperActive = true;
    gk.vx = 0.2;
    gk.vy = 5.4;
    expect(resolveGoalkeeperAnim(gk).action).toBe('run_forward');

    triggerGoalkeeperActionAnim(gk, 'catch', 0.36);
    expect(resolveGoalkeeperAnim(gk).action).toBe('catch');

    triggerGoalkeeperActionAnim(gk, 'smother', 0.36);
    expect(resolveGoalkeeperAnim(gk).action).toBe('smother');

    triggerGoalkeeperActionAnim(gk, 'throw', 0.34);
    expect(resolveGoalkeeperAnim(gk).action).toBe('throw');

    triggerGoalkeeperActionAnim(gk, 'drop_kick', 0.38);
    expect(resolveGoalkeeperAnim(gk).action).toBe('drop_kick');
  });

  it('M5: positions on the goal bisector arc and enters SET_READY split-step when shooter charges', () => {
    const rightWingPos = computeBisectorPosition({ x: 54, y: 12 }, true);
    const leftWingPos = computeBisectorPosition({ x: 14, y: 12 }, true);
    expect(rightWingPos.x).toBeGreaterThan(PITCH.centerX + 0.8);
    expect(leftWingPos.x).toBeLessThan(PITCH.centerX - 0.8);

    const gkReady = createGoalkeeper('top');
    const ball = createBall(PITCH.centerX, 14);
    for (let i = 0; i < 30; i++) {
      stepGoalkeeper(gkReady, ball, 1 / 60, {
        opponentCarrierPos: { x: PITCH.centerX, y: 14 },
        shooterCharging: true,
      });
    }
    expect(gkReady.setPositionReady).toBe(true);
    expect(gkReady.intentMode).toBe('SET_READY');

    // Quando o chute sai, o goleiro em SET_READY tem reação 25% mais rápida que um desprevenido
    const gkUnready = createGoalkeeper('top');
    kickBall(ball, { direction: { x: 0.16, y: -1 }, speed: 28, loft: 1.8, spin: 0 });
    stepGoalkeeper(gkReady, ball, 1 / 60);
    stepGoalkeeper(gkUnready, ball, 1 / 60);
    expect(gkReady.shotReactionTimer).toBeGreaterThan(0);
    expect(gkReady.shotReactionTimer).toBeLessThan(gkUnready.shotReactionTimer);
  });

  it('M5: distinguishes DIVE_LOW vs DIVE_HIGH with calibrated diveSpeed after human reaction delay', () => {
    const gkLow = createGoalkeeper('top');
    const lowShot = createBall(PITCH.centerX, 15);
    kickBall(lowShot, { direction: { x: 0.18, y: -1 }, speed: 28, loft: 0.6, spin: 0 });

    for (let i = 0; i < 45; i++) {
      stepBallPhysics(lowShot, 1 / 60);
      stepGoalkeeper(gkLow, lowShot, 1 / 60, {
        skill: { reactionDelaySec: 0.12 },
      });
      if (gkLow.diving) break;
    }
    expect(gkLow.diving).toBe(true);
    expect(gkLow.diveHeightMode).toBe('low');
    expect(gkLow.intentMode).toBe('DIVE_LOW');

    const gkHigh = createGoalkeeper('top');
    const highShot = createBall(PITCH.centerX, 15);
    kickBall(highShot, { direction: { x: 0.18, y: -1 }, speed: 27, loft: 6.8, spin: 0 });

    for (let i = 0; i < 45; i++) {
      stepBallPhysics(highShot, 1 / 60);
      stepGoalkeeper(gkHigh, highShot, 1 / 60, {
        skill: { reactionDelaySec: 0.12 },
      });
      if (gkHigh.diving) break;
    }
    expect(gkHigh.diving).toBe(true);
    expect(gkHigh.diveHeightMode).toBe('high');
    expect(gkHigh.intentMode).toBe('DIVE_HIGH');
  });

  it('M5: detects claimable aerial crosses into the six-yard box and rushes out (CLAIM_CROSS)', () => {
    const gk = createGoalkeeper('top');
    const crossBall = createBall(22, 5.2);
    kickBall(crossBall, {
      direction: { x: 1, y: 0.05 },
      speed: 13.5,
      loft: 7.4,
      spin: 0,
    });

    const claimPt = findClaimableCrossPoint(gk, crossBall);
    expect(claimPt).not.toBeNull();
    expect(Math.abs(claimPt!.x - PITCH.centerX)).toBeLessThanOrEqual(10.5);

    stepGoalkeeper(gk, crossBall, 1 / 60, {
      allowCatchAndDistribute: true,
    });
    expect(gk.claimingCross).toBe(true);
    expect(gk.intentMode).toBe('CLAIM_CROSS');
  });

  it('M5: closes down the near post and faces the attacker on tight-angle wing attacks near the byline', () => {
    // Cenário da lateral esquerda da área perto da linha de fundo (x=20, y=3.8)
    const tightWingPos = computeBisectorPosition({ x: 20, y: 3.8 }, true);
    expect(tightWingPos.x).toBeLessThan(PITCH.topGoal.leftX + 1.2);
    expect(tightWingPos.y).toBeLessThan(3.8);

    // Chute diagonal quase horizontal da lateral da área deve ser detectado como ameaça no gol
    const diagShot = createBall(20, 3.8);
    kickBall(diagShot, {
      direction: { x: PITCH.centerX - 20, y: 0 - 3.8 },
      speed: 26,
      loft: 0.8,
      spin: 0,
    });
    const pred = predictBallAtLine(diagShot, 1.2, true);
    expect(pred).not.toBeNull();
    expect(pred!.onTarget).toBe(true);
  });
});
