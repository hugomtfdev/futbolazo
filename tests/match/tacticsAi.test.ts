import { describe, expect, it } from 'vitest';
import { PITCH } from '@/engine/match/pitch';
import { createBall } from '@/engine/physics/ball';
import { createPlayer } from '@/engine/match/player';
import {
  computeTacticalTarget,
  createMatchFieldActors,
} from '@/engine/ai/formations';
import {
  createPassRequestState,
  stepTeammateAi,
  triggerPassRequest,
} from '@/engine/ai/teammateAi';
import {
  computeCoverDefenderTarget,
  computeJockeyTarget,
  computeObstacleAvoidanceDribble,
  computeSmartShotDecision,
  evaluatePassLane,
  selectSmartPassTarget,
} from '@/engine/ai/tactics';

describe('21-player AI 2.0 tactics (Sprint 2.6 — G3)', () => {
  it('evaluates pass lanes, recommends lob over mid-lane blocker, and uses relief pass under pressure', () => {
    const origin = { x: 30, y: 60 };
    const target = { x: 30, y: 40 };

    const openLane = evaluatePassLane(origin, target, [{ x: 46, y: 50 }]);
    expect(openLane.openness).toBeGreaterThan(0.9);
    expect(openLane.recommendLob).toBe(false);

    // Marcador plantado bem no meio da linha de passe, mas receptor livre -> recomenda lob!
    const blockedMidLane = evaluatePassLane(origin, target, [{ x: 30.3, y: 50 }]);
    expect(blockedMidLane.openness).toBeLessThan(0.3);
    expect(blockedMidLane.recommendLob).toBe(true);

    // Sob pressão com opção à frente bloqueada e marcada de perto, escolhe desafogo seguro
    const carrier = { id: 'home-LCM', x: 30, y: 55, team: 'home' as const };
    const reliefChoice = selectSmartPassTarget(
      carrier,
      [
        // Atacante à frente totalmente encaixotado por dois marcadores
        { id: 'home-LS', pos: { x: 30, y: 44 }, vel: { x: 0, y: 0 }, isUser: false },
        // Volante livre ao lado/atrás para desafogo
        { id: 'home-RCM', pos: { x: 44, y: 60 }, vel: { x: 0, y: 0 }, isUser: false },
      ],
      [
        { x: 30, y: 49.5 },
        { x: 30.8, y: 44.5 },
        { x: 28, y: 53.5 }, // marcador pressionando portador
      ],
      true,
    );

    expect(reliefChoice).not.toBeNull();
    expect(reliefChoice?.candidate.id).toBe('home-RCM');
    expect(reliefChoice?.isReliefPass).toBe(true);
  });

  it('uses lob pass when user requests pass across a blocked mid-lane', () => {
    const actors = createMatchFieldActors();
    const carrier = actors.find((a) => a.team === 'home' && a.role === 'LCM')!;
    carrier.x = 30;
    carrier.y = 60;
    carrier.hasBall = true;
    carrier.holdBallTimer = 0.25;

    // Afasta outros adversários e posiciona um bloqueador bem no meio da linha até o usuário
    for (const a of actors) {
      if (a.team === 'away') {
        a.x = 6;
        a.y = 12;
      }
    }
    const blocker = actors.find((a) => a.team === 'away' && a.role === 'LCM')!;
    blocker.x = 30.2;
    blocker.y = 50;

    const ball = createBall(30, 59.4);
    const player = createPlayer(30, 40);
    const req = createPassRequestState();
    triggerPassRequest(req);

    const res = stepTeammateAi(actors, player, ball, req, 1 / 60);
    expect(res.kicked).toBe(true);
    expect(res.passToUser).toBe(true);
    expect(ball.vz).toBeGreaterThan(4.0); // lançamento por cima do marcador
    expect(ball.topspin).toBeLessThan(0); // backspin para amortecer na queda
  });

  it('evades frontal defenders laterally during AI dribbling without running into the sideline', () => {
    const carrier = { x: 34, y: 55, team: 'home' as const };
    // Marcador bloqueando exatamente à frente
    const target = computeObstacleAvoidanceDribble(carrier, [{ x: 34.3, y: 51.5 }]);
    expect(Math.abs(target.x - carrier.x)).toBeGreaterThan(1.5);
    expect(target.y).toBeLessThan(carrier.y);

    // Perto da lateral esquerda, deve cortar para dentro (+X)
    const wideCarrier = { x: 7.5, y: 55, team: 'home' as const };
    const wideTarget = computeObstacleAvoidanceDribble(wideCarrier, [{ x: 7.5, y: 52 }]);
    expect(wideTarget.x).toBeGreaterThan(wideCarrier.x + 1.5);
  });

  it('aims at the open corner away from the goalkeeper and chips if GK rushes out', () => {
    const carrier = { x: PITCH.centerX, y: 17, team: 'home' as const };
    const ballPos = { x: PITCH.centerX, y: 16.4 };

    // Goleiro deslocado para a esquerda -> finalização mira o canto direito
    const rightCornerShot = computeSmartShotDecision(
      carrier,
      ballPos,
      PITCH.topGoal,
      { x: PITCH.centerX - 2.2, y: 2.0 },
      [],
    );
    expect(rightCornerShot.shouldShoot).toBe(true);
    expect(rightCornerShot.target.x).toBeGreaterThan(PITCH.centerX);

    // Goleiro muito adiantado -> cavadinha por cobertura com backspin
    const chipShot = computeSmartShotDecision(
      carrier,
      ballPos,
      PITCH.topGoal,
      { x: PITCH.centerX, y: 6.2 },
      [],
    );
    expect(chipShot.shouldShoot).toBe(true);
    expect(chipShot.params.loft).toBeGreaterThanOrEqual(5.0);
    expect(chipShot.params.topspin).toBeLessThan(0);

    // Dois zagueiros colados bloqueando ambos os cantos -> segura o chute para tocar
    const blockedShot = computeSmartShotDecision(
      carrier,
      ballPos,
      PITCH.topGoal,
      { x: PITCH.centerX, y: 2.0 },
      [
        { x: PITCH.centerX - 0.35, y: 14.4 },
        { x: PITCH.centerX + 0.35, y: 14.4 },
      ],
    );
    expect(blockedShot.shouldShoot).toBe(false);
  });

  it('generates off-ball depth runs, fullback overlaps, complementary box presence, and defensive compactness', () => {
    const actors = createMatchFieldActors();
    const striker = actors.find((a) => a.team === 'home' && a.role === 'LS')!;
    const rightBack = actors.find((a) => a.team === 'home' && a.role === 'RB')!;
    const centerBack = actors.find((a) => a.team === 'home' && a.role === 'LCB')!;

    // 1. Facão em profundidade no meio-campo (posse da casa em y = 52)
    const depthRun = computeTacticalTarget(
      striker,
      { x: 24, y: 52 },
      { possessionTeam: 'home', carrierPos: { x: 24, y: 52 }, userPos: { x: 22, y: 40 } },
      actors,
    );
    expect(depthRun.urgentRun).toBe(true);
    expect(depthRun.target.y).toBeLessThan(30); // ataca as costas da zaga adversária

    // 2. Overlap do lateral direito quando a bola está no flanco direito
    const overlap = computeTacticalTarget(
      rightBack,
      { x: 52, y: 46 },
      { possessionTeam: 'home', carrierPos: { x: 52, y: 46 }, userPos: { x: 34, y: 30 } },
      actors,
    );
    expect(overlap.urgentRun).toBe(true);
    expect(overlap.target.x).toBeGreaterThan(58);
    expect(overlap.target.y).toBeLessThan(40);

    // 3. Presença complementar na área (usuário à esquerda -> LS ataca lado direito da área)
    const boxPresence = computeTacticalTarget(
      striker,
      { x: 54, y: 22 },
      { possessionTeam: 'home', carrierPos: { x: 54, y: 22 }, userPos: { x: 28, y: 11 } },
      actors,
    );
    expect(boxPresence.target.y).toBeLessThan(16);
    expect(boxPresence.target.x).toBeGreaterThan(PITCH.centerX + 3);

    // 4. Compactação defensiva sem posse recua mais do que com posse
    const withBall = computeTacticalTarget(
      centerBack,
      { x: 46, y: 54 },
      { possessionTeam: 'home', carrierPos: { x: 46, y: 54 } },
      actors,
    );
    const withoutBall = computeTacticalTarget(
      centerBack,
      { x: 46, y: 54 },
      { possessionTeam: 'away', carrierPos: { x: 46, y: 54 } },
      actors,
    );
    expect(withoutBall.target.y).toBeGreaterThan(withBall.target.y);
  });

  it('uses jockey containment against fast shielded dribblers and cover defender closes passing lane', () => {
    // Portador em alta velocidade protegendo a bola de costas longe da área -> jockey sem se jogar
    const jockeyRes = computeJockeyTarget(
      { x: 34, y: 46 },
      { x: 34, y: 50 },
      { x: 0, y: -7.5 },
      { x: 34, y: 50.7 },
      PITCH.topGoal,
      true,
    );
    expect(jockeyRes.commitTackle).toBe(false);
    expect(jockeyRes.target.y).toBeLessThan(50); // mantém-se entre portador e Gol Norte

    // Portador parado -> gatilho de bote imediato
    const commitRes = computeJockeyTarget(
      { x: 34, y: 47 },
      { x: 34, y: 50 },
      { x: 0, y: 0 },
      { x: 34, y: 49.4 },
      PITCH.topGoal,
      false,
    );
    expect(commitRes.commitTackle).toBe(true);

    // Cobertura fecha linha entre portador e receptor mais próximo do gol defendido
    const coverTarget = computeCoverDefenderTarget(
      { x: 22, y: 52 },
      [
        { x: 42, y: 28 }, // atacante perigoso infiltrado
        { x: 18, y: 78 }, // zagueiro recuado
      ],
      PITCH.topGoal,
    );
    expect(coverTarget.x).toBeGreaterThan(28);
    expect(coverTarget.y).toBeLessThan(44);
  });
});
