import { PITCH } from '@/engine/match/pitch';
import { type BallState, predictBallPath } from '@/engine/physics/ball';
import {
  buildShotParams,
  PLAYER_CONSTANTS,
  type PlayerState,
  type ShotStyle,
} from '@/engine/match/player';
import {
  resolveGoalkeeperAnim,
  type GoalkeeperAnimAction,
  type GoalkeeperState,
  type WallDummy,
} from '@/engine/ai/goalkeeper';
import { type MatchFieldActor } from '@/engine/ai/formations';
import {
  type ActorDebugIntent,
  type TacticalDebugSnapshot,
} from '@/engine/ai/tacticalDebug';
import { type TeamSide } from '@/engine/match/matchRules';
import { type SetPieceKind } from '@/engine/match/setPieces';
import { type Vec2 } from '@/engine/physics/vector2';
import {
  angleToDir8,
  resolvePlayerAnim,
} from '@/engine/renderer/animator';
import {
  drawGoal25DBack,
  drawGoal25DFront,
  PROJECTION_25D,
  project25D,
  projectSunShadow,
} from '@/engine/renderer/goalRenderer';
import {
  ensureBakedStadium,
  STADIUM_LAYOUT,
} from '@/engine/renderer/stadiumRenderer';
import {
  getCharacterSprite,
  getGoalkeeperDiveSprite,
  KIT_GOALKEEPER,
  KIT_GOALKEEPER_HOME,
  KIT_MATCH_AWAY,
  KIT_PLAYER_TRAINING,
  KIT_WALL_DEFENDER,
  type KitPalette,
} from '@/engine/renderer/characterSprites';
import {
  getAtlasAthleteSlice,
  getAtlasGoalkeeperDiveSlice,
  getAtlasGoalkeeperSlice,
} from '@/engine/renderer/spriteAtlas';
import { type AnimAction, type Direction8 } from '@/engine/renderer/animator';

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  color: string;
  size: number;
  life: number;
  maxLife: number;
}

export interface FloatingCallout {
  text: string;
  subtext?: string;
  color: string;
  timer: number;
  maxTimer: number;
}

export interface CameraState {
  x: number;
  y: number;
  pixelsPerMeter: number;
  shakeTime: number;
  shakeIntensity: number;
}

export interface ActiveSetPieceVisual {
  kind: SetPieceKind;
  team: TeamSide;
  spot: Vec2;
  progress: number;
  canTriggerEarly: boolean;
  userIsTaker?: boolean;
  isDirectFreeKick?: boolean;
}

export type BallStyleId = 'classic_br' | 'neon_pro' | 'copa_gold' | 'retro_orange';

export interface BallStyleSpec {
  id: BallStyleId;
  label: string;
  baseLight: string;
  baseMid: string;
  baseDark: string;
  panelColor: string;
  accentColor: string;
}

export const BALL_STYLES: readonly BallStyleSpec[] = [
  {
    id: 'classic_br',
    label: 'Clássica BR',
    baseLight: '#ffffff',
    baseMid: '#f1f5f9',
    baseDark: '#cbd5e1',
    panelColor: '#1e293b',
    accentColor: '#16a34a',
  },
  {
    id: 'neon_pro',
    label: 'Neon Pro',
    baseLight: '#ffffff',
    baseMid: '#ecfeff',
    baseDark: '#a5f3fc',
    panelColor: '#0f172a',
    accentColor: '#22c55e',
  },
  {
    id: 'copa_gold',
    label: 'Copa Ouro',
    baseLight: '#fffbeb',
    baseMid: '#fef3c7',
    baseDark: '#d97706',
    panelColor: '#1e3a8a',
    accentColor: '#f59e0b',
  },
  {
    id: 'retro_orange',
    label: 'Retrô Laranja',
    baseLight: '#ffedd5',
    baseMid: '#fb923c',
    baseDark: '#c2410c',
    panelColor: '#ffffff',
    accentColor: '#7c2d12',
  },
];

export interface ArenaRenderState {
  ball: BallState;
  ballStyle?: BallStyleId;
  player: PlayerState;
  goalkeeper: GoalkeeperState;
  homeGoalkeeper?: GoalkeeperState;
  fieldActors?: MatchFieldActor[];
  homeKit?: KitPalette;
  awayKit?: KitPalette;
  homeGkKit?: KitPalette;
  awayGkKit?: KitPalette;
  wall: WallDummy[];
  camera: CameraState;
  aimWorld: Vec2;
  curveSetting: number;
  shotStyle?: ShotStyle;
  passAssistTarget?: Vec2 | null;
  netRippleTop: number;
  netRippleBottom: number;
  netImpactTopX?: number;
  netImpactBottomX?: number;
  passRequestTimer?: number;
  activeSetPiece?: ActiveSetPieceVisual | null;
  tacticalDebug?: TacticalDebugSnapshot | null;
  celebrationTimer: number;
  particles: Particle[];
  callout: FloatingCallout | null;
  time: number;
}

export function renderArena(
  ctx: CanvasRenderingContext2D,
  viewportWidth: number,
  viewportHeight: number,
  state: ArenaRenderState,
): void {
  const { camera } = state;
  const ppm = camera.pixelsPerMeter;

  let shakeX = 0;
  let shakeY = 0;
  if (camera.shakeTime > 0) {
    const mag = camera.shakeIntensity * Math.min(1, camera.shakeTime * 5);
    shakeX = (Math.random() * 2 - 1) * mag;
    shakeY = (Math.random() * 2 - 1) * mag;
  }

  ctx.save();
  ctx.fillStyle = '#9e9990';
  ctx.fillRect(0, 0, viewportWidth, viewportHeight);

  // Transformação Mundo -> Tela (HD nítido 1:1)
  ctx.translate(viewportWidth / 2 + shakeX, viewportHeight / 2 + shakeY);
  ctx.scale(ppm, ppm);
  ctx.translate(-camera.x, -camera.y);

  // 1. Estádio Brasileiro + Gramado HD pré-renderizado (24 px/m)
  const stadiumImg = ensureBakedStadium();
  ctx.drawImage(
    stadiumImg,
    -STADIUM_LAYOUT.EXTRA_LEFT,
    -STADIUM_LAYOUT.EXTRA_TOP,
    PITCH.width + STADIUM_LAYOUT.EXTRA_LEFT + STADIUM_LAYOUT.EXTRA_RIGHT,
    PITCH.height + STADIUM_LAYOUT.EXTRA_TOP + STADIUM_LAYOUT.EXTRA_BOTTOM,
  );

  // 2. Bandeirinhas de escanteio vermelhas (como no print 5!)
  drawCornerFlags(ctx, state.time);

  // 3. Prévia discreta de curva/mira quando mirando/carregando chute
  drawAimPreview(ctx, state);

  // 4. Camada traseira dos Dois Gols 2.5D (sombras solares, estacas, chão e fundo da rede)
  drawGoal25DBack(ctx, PITCH.topGoal, {
    ripple: state.netRippleTop,
    impactX: state.netImpactTopX,
    time: state.time,
  });
  drawGoal25DBack(ctx, PITCH.bottomGoal, {
    ripple: state.netRippleBottom,
    impactX: state.netImpactBottomX,
    time: state.time,
  });

  // 5. Indicador diegético da bola no chão (halo/estrela sutil estilo NSS 5!)
  drawBallGroundHalo(ctx, state.ball);
  if (state.passAssistTarget && (state.player.hasBall || state.player.isChargingPass)) {
    drawPassAssistRing(ctx, state.passAssistTarget, state.player.isChargingPass, state.time);
  }
  if (state.activeSetPiece) {
    drawSetPieceSpotMarker(ctx, state.activeSetPiece, state.time);
  }

  // 6. Seta verde direcional nos pés do jogador + anel de pedido de passe quando ativo
  drawPlayerGreenArrow(ctx, state.player, state.aimWorld);
  if (state.passRequestTimer && state.passRequestTimer > 0) {
    drawPassRequestRing(ctx, state.player, state.passRequestTimer);
  }

  // 7. Entidades ordenadas por profundidade Y (3/4 top-down)
  const ballOverGoalRoof =
    state.ball.inGoal === null &&
    state.ball.z >= PITCH.goalHeight * 0.96 &&
    (state.ball.y < 1.5 || state.ball.y > PITCH.height - 1.5);

  type DrawItem = { sortY: number; draw: () => void };
  const items: DrawItem[] = [];

  const homeKit = state.homeKit ?? KIT_PLAYER_TRAINING;
  const awayKit = state.awayKit ?? KIT_MATCH_AWAY;
  const awayGkKit = state.awayGkKit ?? KIT_GOALKEEPER;
  const homeGkKit = state.homeGkKit ?? KIT_GOALKEEPER_HOME;

  for (const dummy of state.wall) {
    items.push({
      sortY: dummy.y,
      draw: () => drawWallDummy(ctx, dummy),
    });
  }

  if (state.fieldActors) {
    for (const actor of state.fieldActors) {
      const actorKit = actor.team === 'home' ? homeKit : awayKit;
      items.push({
        sortY: actor.y,
        draw: () => drawMatchFieldActor(ctx, actor, actorKit, state.time),
      });
    }
  }

  items.push({
    sortY: state.goalkeeper.y,
    draw: () => drawGoalkeeper(ctx, state.goalkeeper, state.time, awayGkKit),
  });

  if (state.homeGoalkeeper) {
    const homeGk = state.homeGoalkeeper;
    items.push({
      sortY: homeGk.y,
      draw: () => drawGoalkeeper(ctx, homeGk, state.time, homeGkKit),
    });
  }

  items.push({
    sortY: state.player.y,
    draw: () => drawPlayer(ctx, state.player, homeKit, state.time),
  });

  if (!ballOverGoalRoof) {
    items.push({
      sortY: state.ball.y + 0.12,
      draw: () => {
        drawBallTrail(ctx, state.ball);
        drawBall(ctx, state.ball, state.ballStyle);
      },
    });
  }

  items.sort((a, b) => a.sortY - b.sortY);
  for (const item of items) {
    item.draw();
  }

  // 8. Barra fina flutuando acima da cabeça do atleta (Stamina + Força do chute)
  drawPlayerOverheadBars(ctx, state.player);

  // 9. Camada frontal dos Dois Gols 2.5D (teto da rede, postes cilíndricos e travessão elevado)
  drawGoal25DFront(ctx, PITCH.topGoal, {
    ripple: state.netRippleTop,
    impactX: state.netImpactTopX,
    time: state.time,
  });
  drawGoal25DFront(ctx, PITCH.bottomGoal, {
    ripple: state.netRippleBottom,
    impactX: state.netImpactBottomX,
    time: state.time,
  });

  // Se a bola passou por cima do travessão/teto do gol, renderiza acima da rede
  if (ballOverGoalRoof) {
    drawBallTrail(ctx, state.ball);
    drawBall(ctx, state.ball, state.ballStyle);
  }

  // 10. Partículas sutis
  drawParticles(ctx, state.particles);

  // 10.2. Raio-X Tático da IA (F3 — vetores de intenção, linhas de passe, previsão e cápsula do goleiro)
  if (state.tacticalDebug) {
    drawTacticalDebugOverlay(ctx, state.tacticalDebug, ppm);
  }

  ctx.restore();

  // 10.5. Atmosfera sutil de luz solar de fim de tarde + vinheta discreta nas bordas
  const vig = ctx.createRadialGradient(
    viewportWidth / 2,
    viewportHeight / 2,
    viewportWidth * 0.36,
    viewportWidth / 2,
    viewportHeight / 2,
    viewportWidth * 0.72,
  );
  vig.addColorStop(0, 'rgba(255, 244, 210, 0.02)');
  vig.addColorStop(1, 'rgba(12, 22, 10, 0.14)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, viewportWidth, viewportHeight);

  // 11. Minimapa / Radar verde translúcido na lateral esquerda central (como nos prints 3, 4 e 5!)
  drawMinimapRadar(ctx, viewportHeight, state);

  // 12. Banner central de evento (GOLAÇO!, NA TRAVE!, DEFENDEU!)
  if (state.callout && state.callout.timer > 0) {
    drawSportsCallout(ctx, viewportWidth, viewportHeight, state.callout);
  }
}

function drawCornerFlags(ctx: CanvasRenderingContext2D, time: number): void {
  const wave = Math.sin(time * 7) * 0.1;
  const flagHeight = 1.5;
  const corners = [
    { x: 0, y: 0 },
    { x: PITCH.width, y: 0 },
    { x: 0, y: PITCH.height },
    { x: PITCH.width, y: PITCH.height },
  ];

  for (const c of corners) {
    const top = project25D(c.x, c.y, flagHeight);
    const sh = projectSunShadow(c.x, c.y, flagHeight);

    // Sombra solar alinhada aos gols
    ctx.strokeStyle = 'rgba(10, 24, 6, 0.28)';
    ctx.lineWidth = 0.09;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(c.x, c.y);
    ctx.lineTo(sh.x, sh.y);
    ctx.stroke();

    // Haste branca
    ctx.strokeStyle = '#f8fafc';
    ctx.lineWidth = 0.08;
    ctx.beginPath();
    ctx.moveTo(c.x, c.y);
    ctx.lineTo(top.x, top.y);
    ctx.stroke();

    // Flâmula vermelha ondulando ao vento
    ctx.fillStyle = '#dc2626';
    ctx.beginPath();
    ctx.moveTo(top.x, top.y);
    ctx.lineTo(top.x + 0.56, top.y + 0.16 + wave);
    ctx.lineTo(top.x, top.y + 0.34);
    ctx.closePath();
    ctx.fill();
  }
}

function drawAimPreview(ctx: CanvasRenderingContext2D, state: ArenaRenderState): void {
  const userTakingSetPiece = Boolean(state.activeSetPiece?.userIsTaker);
  if (state.activeSetPiece && !userTakingSetPiece) return;
  const { player, ball, aimWorld, curveSetting } = state;
  const distToBall = Math.hypot(player.x - ball.x, player.y - ball.y);
  if (
    !userTakingSetPiece &&
    !player.hasBall &&
    distToBall > 2.4 &&
    !player.isCharging &&
    !player.isChargingPass
  ) {
    return;
  }

  const shotStyle: ShotStyle = state.shotStyle ?? 'normal';

  if (player.isChargingPass) {
    const target = state.passAssistTarget ?? aimWorld;
    ctx.save();
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.72)';
    ctx.lineWidth = 0.12;
    ctx.setLineDash([0.55, 0.45]);
    ctx.beginPath();
    ctx.moveTo(ball.x, ball.y);
    ctx.lineTo(target.x, target.y);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
    return;
  }

  const chargeRatio = player.isCharging
    ? Math.max(0.15, player.chargeTime / PLAYER_CONSTANTS.MAX_CHARGE_TIME)
    : 0.45;

  const previewParams = buildShotParams(player, aimWorld, chargeRatio, curveSetting, shotStyle);
  const path = predictBallPath(
    ball.x,
    ball.y,
    previewParams,
    player.isCharging ? 20 : 12,
    0.032,
  );

  ctx.save();
  path.forEach((pt, idx) => {
    const alpha = (1 - idx / path.length) * (player.isCharging ? 0.78 : 0.35);
    const radius = Math.max(0.08, 0.16 - idx * 0.004);
    const colorRgb =
      shotStyle === 'chip'
        ? '167, 139, 250'
        : shotStyle === 'low'
          ? '56, 189, 248'
          : '255, 224, 51';
    ctx.fillStyle = player.isCharging
      ? `rgba(${colorRgb}, ${alpha})`
      : `rgba(255, 255, 255, ${alpha})`;
    ctx.beginPath();
    ctx.arc(pt.x, pt.y - pt.z * PROJECTION_25D.Z_LIFT, radius, 0, Math.PI * 2);
    ctx.fill();
  });

  // Retícula sutil na posição do cursor
  ctx.strokeStyle = player.isCharging
    ? shotStyle === 'chip'
      ? 'rgba(167, 139, 250, 0.88)'
      : shotStyle === 'low'
        ? 'rgba(56, 189, 248, 0.88)'
        : 'rgba(255, 224, 51, 0.85)'
    : 'rgba(255, 255, 255, 0.45)';
  ctx.lineWidth = 0.09;
  ctx.beginPath();
  ctx.arc(aimWorld.x, aimWorld.y, 0.52, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

function drawPassAssistRing(
  ctx: CanvasRenderingContext2D,
  target: Vec2,
  chargingPass: boolean,
  time: number,
): void {
  const pulse = 0.85 + Math.sin(time * 9) * 0.1;
  ctx.save();
  ctx.strokeStyle = chargingPass
    ? 'rgba(56, 189, 248, 0.92)'
    : 'rgba(56, 189, 248, 0.48)';
  ctx.lineWidth = chargingPass ? 0.14 : 0.1;
  ctx.setLineDash([0.35, 0.25]);
  ctx.beginPath();
  ctx.arc(target.x, target.y + 0.08, 0.95 * pulse, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.restore();
}

function drawPlayerGreenArrow(
  ctx: CanvasRenderingContext2D,
  player: PlayerState,
  aimWorld: Vec2,
): void {
  const aimAngle = Math.atan2(aimWorld.y - player.y, aimWorld.x - player.x);

  ctx.save();
  ctx.translate(player.x, player.y + 0.1);
  ctx.rotate(aimAngle);

  // Seta verde vibrante com contorno escuro (igual aos prints 3, 4 e 5 do NSS 5!)
  ctx.beginPath();
  ctx.moveTo(1.75, 0);
  ctx.lineTo(0.85, -0.62);
  ctx.lineTo(0.85, -0.26);
  ctx.lineTo(0.15, -0.26);
  ctx.lineTo(0.15, 0.26);
  ctx.lineTo(0.85, 0.26);
  ctx.lineTo(0.85, 0.62);
  ctx.closePath();

  ctx.fillStyle = '#25e61e';
  ctx.fill();
  ctx.strokeStyle = '#0c290b';
  ctx.lineWidth = 0.11;
  ctx.stroke();
  ctx.restore();
}

function drawPlayerOverheadBars(
  ctx: CanvasRenderingContext2D,
  player: PlayerState,
): void {
  const barW = 2.4;
  const barH = 0.34;
  const bx = player.x - barW / 2;
  const by = player.y - 2.35;

  // Barra de Stamina fina acima da cabeça (fundo preto + preenchimento verde vivo, igual prints 3-5!)
  ctx.fillStyle = '#090d0a';
  ctx.fillRect(bx - 0.08, by - 0.08, barW + 0.16, barH + 0.16);

  const staminaRatio = Math.max(0, Math.min(1, player.stamina / 100));
  ctx.fillStyle =
    staminaRatio > 0.5 ? '#25e61e' : staminaRatio > 0.25 ? '#facc15' : '#ef4444';
  ctx.fillRect(bx, by, barW * staminaRatio, barH);

  // Barra de força logo abaixo quando segurando o chute ou o passe
  if (player.isCharging) {
    const ratio = Math.min(1, player.chargeTime / PLAYER_CONSTANTS.MAX_CHARGE_TIME);
    const pby = by + barH + 0.18;
    ctx.fillStyle = '#090d0a';
    ctx.fillRect(bx - 0.08, pby - 0.08, barW + 0.16, barH + 0.16);
    ctx.fillStyle = ratio < 0.55 ? '#fde047' : ratio < 0.85 ? '#fb923c' : '#ef4444';
    ctx.fillRect(bx, pby, barW * ratio, barH);
  } else if (player.isChargingPass) {
    const ratio = Math.min(1, player.passChargeTime / PLAYER_CONSTANTS.MAX_PASS_CHARGE_TIME);
    const pby = by + barH + 0.18;
    ctx.fillStyle = '#090d0a';
    ctx.fillRect(bx - 0.08, pby - 0.08, barW + 0.16, barH + 0.16);
    ctx.fillStyle = '#38bdf8';
    ctx.fillRect(bx, pby, barW * ratio, barH);
  }
}

function drawCastShadow(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  rx: number,
  ry: number,
  heightMeters = 1.65,
): void {
  ctx.save();
  // Sombra de contato suave sob os pés
  ctx.fillStyle = 'rgba(10, 24, 6, 0.26)';
  ctx.beginPath();
  ctx.ellipse(x + 0.08, y + 0.06, rx * 0.75, ry * 0.72, 0, 0, Math.PI * 2);
  ctx.fill();

  // Projeção solar direcional coerente com os gols e placas (para baixo-direita)
  const tipX = x + heightMeters * PROJECTION_25D.SUN_DX * 0.62;
  const tipY = y + heightMeters * PROJECTION_25D.SUN_DY * 0.62;
  const midX = (x + tipX) * 0.5;
  const midY = (y + tipY) * 0.5;
  const angle = Math.atan2(tipY - y, tipX - x);
  const len = Math.hypot(tipX - x, tipY - y) * 0.65;

  ctx.fillStyle = 'rgba(10, 24, 6, 0.20)';
  ctx.beginPath();
  ctx.ellipse(midX, midY, Math.max(rx, len), ry * 0.72, angle, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawAthleteSprite(
  ctx: CanvasRenderingContext2D,
  palette: KitPalette,
  dir: Direction8,
  action: AnimAction,
  frame: number,
  x: number,
  y: number,
  scale = 1.0,
): void {
  const atlasSlice = getAtlasAthleteSlice(palette, dir, action, frame);
  if (atlasSlice) {
    // Escala calibrada para orthoScale = 2.75m (mantém estatura ~1.80m real em campo com folga para carrinho/cabeceio)
    const drawW = 2.56 * scale;
    const drawH = 2.99 * scale;
    ctx.drawImage(
      atlasSlice.image,
      atlasSlice.sx,
      atlasSlice.sy,
      atlasSlice.sw,
      atlasSlice.sh,
      x - drawW / 2,
      y - drawH * 0.71,
      drawW,
      drawH,
    );
    return;
  }

  // Fallback instantâneo apenas durante os milissegundos iniciais de carregamento do PNG
  const fallback = getCharacterSprite(palette, dir, action, frame);
  const drawW = 1.72 * scale;
  const drawH = 2.0 * scale;
  ctx.drawImage(fallback, x - drawW / 2, y - drawH * 0.78, drawW, drawH);
}

function drawWallDummy(ctx: CanvasRenderingContext2D, dummy: WallDummy): void {
  drawCastShadow(ctx, dummy.x, dummy.y, 0.45, 0.26, 1.72);
  drawAthleteSprite(ctx, KIT_WALL_DEFENDER, 'S', 'idle', 0, dummy.x, dummy.y, 0.98);
}

function drawPassRequestRing(
  ctx: CanvasRenderingContext2D,
  player: PlayerState,
  timer: number,
): void {
  const maxDur = 0.85;
  const progress = 1 - Math.max(0, Math.min(1, timer / maxDur));
  const radius = 0.9 + progress * 1.55;
  const alpha = Math.max(0, 1 - progress);

  ctx.save();
  // Onda verde expansiva nos pés do atleta
  ctx.strokeStyle = `rgba(37, 230, 30, ${alpha * 0.92})`;
  ctx.lineWidth = 0.14;
  ctx.beginPath();
  ctx.arc(player.x, player.y + 0.1, radius, 0, Math.PI * 2);
  ctx.stroke();

  // Rótulo diegético limpo "PASSE!"
  ctx.font = '900 1.05px "Barlow Condensed", "Arial Narrow", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = `rgba(10, 24, 10, ${Math.min(1, alpha * 1.2) * 0.85})`;
  ctx.fillText('PASSE!', player.x + 0.07, player.y + 1.55 + 0.07);
  ctx.fillStyle = `rgba(248, 255, 235, ${Math.min(1, alpha * 1.25)})`;
  ctx.fillText('PASSE!', player.x, player.y + 1.55);
  ctx.restore();
}

function drawMatchFieldActor(
  ctx: CanvasRenderingContext2D,
  actor: MatchFieldActor,
  kit: KitPalette,
  time = 0,
): void {
  if (actor.hasBall) {
    ctx.save();
    ctx.strokeStyle =
      actor.team === 'home'
        ? 'rgba(250, 204, 21, 0.75)'
        : 'rgba(239, 68, 68, 0.82)';
    ctx.lineWidth = 0.11;
    ctx.beginPath();
    ctx.arc(actor.x, actor.y + 0.08, 0.85, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }
  let jumpLiftY = 0;
  if (actor.headerJumpTimer > 0) {
    const progress = 1 - Math.max(0, Math.min(1, actor.headerJumpTimer / 0.34));
    const jumpZ = Math.sin(progress * Math.PI) * 0.92;
    jumpLiftY = jumpZ * PROJECTION_25D.Z_LIFT;
  }
  if (actor.tackleTimer > 0 && actor.tackleKind === 'slide') {
    const alpha = Math.min(1, actor.tackleTimer / 0.36);
    ctx.save();
    ctx.strokeStyle = `rgba(224, 242, 254, ${alpha * 0.78})`;
    ctx.lineWidth = 0.38;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(actor.x - actor.tackleDirX * 1.4, actor.y - actor.tackleDirY * 1.4);
    ctx.lineTo(actor.x + actor.tackleDirX * 0.4, actor.y + actor.tackleDirY * 0.4);
    ctx.stroke();
    ctx.lineCap = 'butt';
    ctx.restore();
  }
  drawCastShadow(ctx, actor.x, actor.y, 0.46, 0.27, 1.72);
  const speed = Math.hypot(actor.vx, actor.vy);
  const dir8 = actor.facingDir8 ?? angleToDir8(actor.facing);
  const { action, frame } = resolvePlayerAnim(
    speed,
    actor.stridePhase,
    actor.kickAnimTimer,
    {
      gait: actor.gait,
      kickAnimKind: actor.kickAnimKind,
      firstTouchTimer: actor.firstTouchTimer,
      headerJumpTimer: actor.headerJumpTimer,
      tackleTimer: actor.tackleTimer,
      tackleKind: actor.tackleKind,
      time: time + actor.jerseyNumber * 0.19,
    },
  );
  drawAthleteSprite(ctx, kit, dir8, action, frame, actor.x, actor.y - jumpLiftY, 1.0);
}

function mapGoalkeeperActionForFacing(
  action: GoalkeeperAnimAction,
  facing: 'S' | 'N',
): GoalkeeperAnimAction {
  // Na linha 'N' (rotacionada 180° no Blender), esquerda/direita locais invertem na tela
  if (facing === 'S') return action;
  if (action === 'sidestep_left') return 'sidestep_right';
  if (action === 'sidestep_right') return 'sidestep_left';
  if (action === 'dive_left') return 'dive_right';
  if (action === 'dive_right') return 'dive_left';
  return action;
}

function drawGoalkeeper(
  ctx: CanvasRenderingContext2D,
  gk: GoalkeeperState,
  time: number,
  kit: KitPalette = KIT_GOALKEEPER,
): void {
  if (gk.hasBall) {
    ctx.save();
    ctx.strokeStyle =
      gk.side === 'bottom'
        ? 'rgba(56, 189, 248, 0.85)'
        : 'rgba(239, 68, 68, 0.82)';
    ctx.lineWidth = 0.12;
    ctx.beginPath();
    ctx.arc(gk.x, gk.y + 0.08, 0.92, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }
  const { action, frame } = resolveGoalkeeperAnim(gk);
  const gkFacing: 'S' | 'N' = gk.side === 'top' ? 'S' : 'N';
  const baseFacingRad = gk.side === 'top' ? Math.PI / 2 : -Math.PI / 2;
  let angleDiff = gk.facing - baseFacingRad;
  while (angleDiff > Math.PI) angleDiff -= Math.PI * 2;
  while (angleDiff < -Math.PI) angleDiff += Math.PI * 2;

  const gkSpeed = Math.hypot(gk.vx, gk.vy);
  const isAngledTowardWing = Math.abs(angleDiff) > 0.42; // > ~24° fora do eixo vertical
  const isSprintingReposition =
    !gk.diving &&
    gk.actionAnim === 'none' &&
    gkSpeed > 3.6 &&
    (gk.sweeperActive || gk.claimingCross || isAngledTowardWing);

  // Quando o atacante está na lateral da área ou o goleiro corre para fechar o ângulo,
  // usa o atlas 8-direções para encarar o atacante de frente (fim do "andar de caranguejo"!)
  if (
    !gk.diving &&
    gk.actionAnim === 'none' &&
    (isAngledTowardWing || isSprintingReposition)
  ) {
    drawCastShadow(ctx, gk.x, gk.y, 0.48, 0.28, 1.76);
    const moveAngle = gkSpeed > 0.45 ? Math.atan2(gk.vy, gk.vx) : gk.facing;
    if (isSprintingReposition) {
      const runDir8 = angleToDir8(moveAngle);
      const runFrame = Math.floor(gk.animPhase * 0.9) % 6;
      drawAthleteSprite(ctx, kit, runDir8, 'run', runFrame, gk.x, gk.y, 1.04);
    } else if (gkSpeed > 0.65) {
      const jogDir8 = angleToDir8(gk.facing);
      const jogFrame = Math.floor(gk.animPhase * 0.9) % 6;
      drawAthleteSprite(ctx, kit, jogDir8, 'jog', jogFrame, gk.x, gk.y, 1.04);
    } else {
      const readyDir8 = angleToDir8(gk.facing);
      drawAthleteSprite(ctx, kit, readyDir8, 'gk_ready', 0, gk.x, gk.y, 1.04);
    }
    return;
  }

  const mappedAction = mapGoalkeeperActionForFacing(action, gkFacing);
  const dedicatedSlice = getAtlasGoalkeeperSlice(kit, gkFacing, mappedAction, frame);

  if (dedicatedSlice) {
    // Todas as ações do goleiro compartilham exatamente a mesma escala ortográfica (3.15m x 2.45m * 1.09)
    let diveLiftY = 0;
    if (gk.diving) {
      const diveProg =
        1 - Math.max(0, Math.min(1, gk.diveTimer / Math.max(0.01, gk.diveDuration)));
      if (gk.diveHeightMode === 'high') {
        // Ponte aérea: goleiro salta visivelmente em altura para alcançar chutes na gaveta!
        diveLiftY = Math.sin(diveProg * Math.PI) * 0.95 * PROJECTION_25D.Z_LIFT;
      }
      drawCastShadow(ctx, gk.x + gk.diveDirX * 0.15, gk.y + 0.14, 1.05, 0.34, 0.85);
    } else {
      drawCastShadow(ctx, gk.x, gk.y, 0.48, 0.28, 1.76);
    }
    const drawW = 3.43;
    const drawH = 2.67;
    ctx.drawImage(
      dedicatedSlice.image,
      dedicatedSlice.sx,
      dedicatedSlice.sy,
      dedicatedSlice.sw,
      dedicatedSlice.sh,
      gk.x - drawW / 2,
      gk.y - diveLiftY - drawH * 0.68,
      drawW,
      drawH,
    );
    return;
  }

  // Fallback enquanto carrega o PNG dedicado
  void time;
  if (gk.diving) {
    drawCastShadow(ctx, gk.x, gk.y + 0.15, 1.05, 0.34, 0.9);
    const diveSlice = getAtlasGoalkeeperDiveSlice(kit, gk.diveDirX);
    if (diveSlice) {
      const drawW = 3.25;
      const drawH = 2.17;
      ctx.drawImage(
        diveSlice.image,
        diveSlice.sx,
        diveSlice.sy,
        diveSlice.sw,
        diveSlice.sh,
        gk.x - drawW / 2,
        gk.y - drawH * 0.56,
        drawW,
        drawH,
      );
    } else {
      const diveSprite = getGoalkeeperDiveSprite(kit, gk.diveDirX);
      const drawW = 2.4;
      const drawH = 1.2;
      ctx.drawImage(diveSprite, gk.x - drawW / 2, gk.y - drawH * 0.62, drawW, drawH);
    }
  } else {
    drawCastShadow(ctx, gk.x, gk.y, 0.48, 0.28, 1.76);
    drawAthleteSprite(ctx, kit, gkFacing, 'gk_ready', 0, gk.x, gk.y, 1.02);
  }
}

function drawPlayer(
  ctx: CanvasRenderingContext2D,
  player: PlayerState,
  kit: KitPalette = KIT_PLAYER_TRAINING,
  time = 0,
): void {
  // Feedback diegético no chão: Finta/Corte Seco e Bote em Pé vs Carrinho
  if (player.feintTimer > 0) {
    const alpha = Math.min(1, player.feintTimer / PLAYER_CONSTANTS.FEINT_DURATION);
    ctx.save();
    ctx.strokeStyle = `rgba(132, 204, 22, ${alpha * 0.9})`;
    ctx.lineWidth = 0.13;
    ctx.setLineDash([0.3, 0.2]);
    ctx.beginPath();
    ctx.arc(player.x, player.y + 0.08, 0.85 + (1 - alpha) * 0.45, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
  }

  if (player.tackleTimer > 0) {
    const isSlide = player.tackleKind === 'slide';
    const maxDur = isSlide
      ? PLAYER_CONSTANTS.SLIDE_TACKLE_DURATION
      : PLAYER_CONSTANTS.TACKLE_DURATION;
    const alpha = Math.min(1, player.tackleTimer / maxDur);
    ctx.save();
    if (isSlide) {
      // Rastro alongado de carrinho na grama
      ctx.strokeStyle = `rgba(224, 242, 254, ${alpha * 0.82})`;
      ctx.lineWidth = 0.42;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(player.x - player.tackleDirX * 1.5, player.y - player.tackleDirY * 1.5);
      ctx.lineTo(player.x + player.tackleDirX * 0.45, player.y + player.tackleDirY * 0.45);
      ctx.stroke();
      ctx.lineCap = 'butt';
    } else {
      ctx.strokeStyle = `rgba(56, 189, 248, ${alpha * 0.85})`;
      ctx.lineWidth = 0.14;
      ctx.beginPath();
      ctx.arc(player.x, player.y + 0.08, 0.92, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  // Elevação visual suave em salto de cabeceio
  let jumpLiftY = 0;
  if (player.headerJumpTimer > 0) {
    const progress = 1 - Math.max(0, Math.min(1, player.headerJumpTimer / 0.34));
    const jumpZ = Math.sin(progress * Math.PI) * 0.95;
    jumpLiftY = jumpZ * PROJECTION_25D.Z_LIFT;
  }

  drawCastShadow(ctx, player.x, player.y, 0.48, 0.28, 1.72);

  const speed = Math.hypot(player.vx, player.vy);
  const dir8 = player.facingDir8 ?? angleToDir8(player.facing);
  const { action, frame } = resolvePlayerAnim(
    speed,
    player.stridePhase,
    player.kickAnimTimer,
    {
      gait: player.gait,
      kickAnimKind: player.kickAnimKind,
      firstTouchTimer: player.firstTouchTimer,
      headerJumpTimer: player.headerJumpTimer,
      tackleTimer: player.tackleTimer,
      tackleKind: player.tackleKind,
      time,
    },
  );

  drawAthleteSprite(ctx, kit, dir8, action, frame, player.x, player.y - jumpLiftY, 1.0);
}

function drawBallGroundHalo(ctx: CanvasRenderingContext2D, ball: BallState): void {
  // Estrela / halo sutil sob a bola no gramado (igual aos prints 4 e 5 do NSS 5!)
  const rOuter = 0.72 + Math.min(0.4, ball.z * 0.08);
  const rInner = rOuter * 0.42;

  ctx.save();
  ctx.translate(ball.x, ball.y);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.24)';
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? rOuter : rInner;
    const angle = (i * Math.PI) / 5 - Math.PI / 2;
    const px = Math.cos(angle) * r;
    const py = Math.sin(angle) * r;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawSetPieceSpotMarker(
  ctx: CanvasRenderingContext2D,
  setPiece: ActiveSetPieceVisual,
  time: number,
): void {
  const { spot, team, kind, progress, userIsTaker, isDirectFreeKick } = setPiece;
  const isHome = team === 'home';
  const accent =
    kind === 'penalty'
      ? '#facc15'
      : isHome
        ? '#4ade80'
        : '#f87171';
  const pulse = 1 + Math.sin(time * 9) * 0.12;

  ctx.save();
  ctx.translate(spot.x, spot.y);

  // Linha de spray regulamentar de 9.15m em faltas diretas
  if (kind === 'free_kick' && isDirectFreeKick) {
    ctx.strokeStyle = 'rgba(248, 250, 252, 0.24)';
    ctx.lineWidth = 0.1;
    ctx.setLineDash([0.65, 0.55]);
    ctx.beginPath();
    ctx.arc(0, 0, 9.15, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  // Halo pulsante no chão
  ctx.strokeStyle =
    kind === 'penalty'
      ? 'rgba(250, 204, 21, 0.65)'
      : isHome
        ? 'rgba(74, 222, 128, 0.55)'
        : 'rgba(248, 113, 113, 0.55)';
  ctx.lineWidth = 0.14;
  ctx.beginPath();
  ctx.arc(0, 0, 1.35 * pulse, 0, Math.PI * 2);
  ctx.stroke();

  // Arco de contagem regressiva (ou anel de controle quando o usuário está cobrando)
  if (!userIsTaker) {
    ctx.strokeStyle = accent;
    ctx.lineWidth = 0.22;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(
      0,
      0,
      1.05,
      -Math.PI / 2,
      -Math.PI / 2 + Math.max(0.05, Math.min(1, progress)) * Math.PI * 2,
    );
    ctx.stroke();
  }

  // Rótulo diegético compacto
  const label =
    kind === 'throw_in'
      ? 'LATERAL'
      : kind === 'corner'
        ? 'ESCANTEIO'
        : kind === 'free_kick'
          ? userIsTaker
            ? 'FALTA • MIRE E CHUTE'
            : 'FALTA'
          : kind === 'penalty'
            ? userIsTaker
              ? 'PÊNALTI • MIRE E CHUTE'
              : 'PÊNALTI'
            : 'TIRO DE META';
  const labelY = spot.y < 10 ? 2.45 : -2.0;

  ctx.font = '800 0.88px "Barlow Condensed", "Inter", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineWidth = 0.24;
  ctx.strokeStyle = 'rgba(10, 15, 22, 0.88)';
  ctx.strokeText(label, 0, labelY);
  ctx.fillStyle = accent;
  ctx.fillText(label, 0, labelY);

  ctx.restore();
}

function drawBallTrail(ctx: CanvasRenderingContext2D, ball: BallState): void {
  if (ball.trail.length < 2) return;
  const hasStrongSpin = Math.abs(ball.spin) > 0.22;

  ctx.save();
  for (let i = 1; i < ball.trail.length; i++) {
    const prev = ball.trail[i - 1];
    const curr = ball.trail[i];
    const progress = i / ball.trail.length;
    const alpha = progress * 0.42;

    ctx.strokeStyle = hasStrongSpin
      ? `rgba(255, 226, 74, ${alpha})`
      : `rgba(255, 255, 255, ${alpha})`;
    ctx.lineWidth = Math.max(0.05, progress * 0.22);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(prev.x, prev.y - prev.z * PROJECTION_25D.Z_LIFT);
    ctx.lineTo(curr.x, curr.y - curr.z * PROJECTION_25D.Z_LIFT);
    ctx.stroke();
  }
  ctx.restore();
}

function drawBall(
  ctx: CanvasRenderingContext2D,
  ball: BallState,
  ballStyleId: BallStyleId = 'classic_br',
): void {
  const style =
    BALL_STYLES.find((s) => s.id === ballStyleId) ?? BALL_STYLES[0];
  const baseRadius = 0.36;
  const heightScale = 1 + Math.min(0.42, ball.z * 0.095);
  const drawRadius = baseRadius * heightScale;
  const liftY = ball.z * PROJECTION_25D.Z_LIFT;

  ctx.save();
  // Sombra no gramado alinhada à mesma direção solar dos gols 2.5D
  const shadowScale = Math.max(0.45, 1 - ball.z * 0.08);
  const shadowAlpha = Math.max(0.14, 0.38 - ball.z * 0.04);
  ctx.fillStyle = `rgba(10, 22, 6, ${shadowAlpha})`;
  ctx.beginPath();
  ctx.ellipse(
    ball.x + 0.14 + ball.z * PROJECTION_25D.SUN_DX * 0.35,
    ball.y + 0.11 + ball.z * PROJECTION_25D.SUN_DY * 0.35,
    baseRadius * shadowScale * 1.12,
    baseRadius * shadowScale * 0.78,
    0,
    0,
    Math.PI * 2,
  );
  ctx.fill();

  const cx = ball.x;
  const cy = ball.y - liftY;
  ctx.translate(cx, cy);

  // Recorte circular para o volume 3D e gomos rolantes
  ctx.save();
  ctx.beginPath();
  ctx.arc(0, 0, drawRadius, 0, Math.PI * 2);
  ctx.clip();

  // Gradiente radial 3D simulando esfera iluminada de cima-esquerda
  const grad = ctx.createRadialGradient(
    -drawRadius * 0.32,
    -drawRadius * 0.35,
    drawRadius * 0.12,
    0,
    0,
    drawRadius * 1.05,
  );
  grad.addColorStop(0, style.baseLight);
  grad.addColorStop(0.68, style.baseMid);
  grad.addColorStop(1, style.baseDark);
  ctx.fillStyle = grad;
  ctx.fillRect(-drawRadius, -drawRadius, drawRadius * 2, drawRadius * 2);

  // Rolamento realista dos gomos na direção do movimento
  const moveAngle =
    Math.hypot(ball.vx, ball.vy) > 0.25 ? Math.atan2(ball.vy, ball.vx) : 0;
  ctx.rotate(moveAngle);
  const rollOffset = ((ball.rotation % (Math.PI * 2)) / (Math.PI * 2)) * drawRadius * 1.4 - drawRadius * 0.7;

  // Pentágono central + 2 gomos laterais com detalhe colorido
  const drawPentagon = (px: number, py: number, r: number, color: string) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    for (let i = 0; i < 5; i++) {
      const a = (i * Math.PI * 2) / 5 - Math.PI / 2;
      const vx = px + Math.cos(a) * r;
      const vy = py + Math.sin(a) * r;
      if (i === 0) ctx.moveTo(vx, vy);
      else ctx.lineTo(vx, vy);
    }
    ctx.closePath();
    ctx.fill();
  };

  drawPentagon(rollOffset, 0, drawRadius * 0.34, style.panelColor);
  drawPentagon(rollOffset - drawRadius * 1.02, drawRadius * 0.56, drawRadius * 0.28, style.panelColor);
  drawPentagon(rollOffset + drawRadius * 1.02, -drawRadius * 0.56, drawRadius * 0.28, style.panelColor);
  drawPentagon(rollOffset - drawRadius * 0.22, -drawRadius * 0.88, drawRadius * 0.24, style.accentColor);
  drawPentagon(rollOffset + drawRadius * 0.22, drawRadius * 0.88, drawRadius * 0.24, style.accentColor);

  // Sombra sutil inferior para dar peso esférico
  const rimShade = ctx.createLinearGradient(-drawRadius, -drawRadius, drawRadius, drawRadius);
  rimShade.addColorStop(0, 'rgba(255,255,255,0.22)');
  rimShade.addColorStop(0.55, 'rgba(0,0,0,0)');
  rimShade.addColorStop(1, 'rgba(15,23,42,0.26)');
  ctx.fillStyle = rimShade;
  ctx.fillRect(-drawRadius, -drawRadius, drawRadius * 2, drawRadius * 2);
  ctx.restore();

  // Contorno fino nítido para leitura no gramado HD
  ctx.strokeStyle = 'rgba(15, 23, 42, 0.82)';
  ctx.lineWidth = 0.055;
  ctx.beginPath();
  ctx.arc(0, 0, drawRadius, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

function drawParticles(ctx: CanvasRenderingContext2D, particles: Particle[]): void {
  for (const p of particles) {
    const alpha = Math.max(0, p.life / p.maxLife);
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.size * 0.45, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

function drawMinimapRadar(
  ctx: CanvasRenderingContext2D,
  viewportHeight: number,
  state: ArenaRenderState,
): void {
  const mapW = 72;
  const mapH = 110;
  const x0 = 14;
  const y0 = Math.round(viewportHeight * 0.44);

  ctx.save();
  // Retângulo verde translúcido (igual aos prints 3, 4 e 5!)
  ctx.fillStyle = 'rgba(128, 224, 118, 0.52)';
  ctx.fillRect(x0, y0, mapW, mapH);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.8)';
  ctx.lineWidth = 1.2;
  ctx.strokeRect(x0, y0, mapW, mapH);

  // Meio-campo, círculo central e áreas no minimapa
  ctx.beginPath();
  ctx.moveTo(x0, y0 + mapH / 2);
  ctx.lineTo(x0 + mapW, y0 + mapH / 2);
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(x0 + mapW / 2, y0 + mapH / 2, 10, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeRect(x0 + mapW * 0.22, y0, mapW * 0.56, 17);
  ctx.strokeRect(x0 + mapW * 0.22, y0 + mapH - 17, mapW * 0.56, 17);

  const toMapX = (wx: number) =>
    x0 + Math.max(0, Math.min(1, wx / PITCH.width)) * mapW;
  const toMapY = (wy: number) =>
    y0 + Math.max(0, Math.min(1, wy / PITCH.height)) * mapH;

  // Barreira (Arena de Treino)
  ctx.fillStyle = '#dc2626';
  for (const d of state.wall) {
    ctx.beginPath();
    ctx.arc(toMapX(d.x), toMapY(d.y), 2.2, 0, Math.PI * 2);
    ctx.fill();
  }

  // Os 19 atletas de linha da partida 11v11 (companheiros e adversários)
  if (state.fieldActors) {
    for (const actor of state.fieldActors) {
      ctx.fillStyle = actor.team === 'home' ? '#fde047' : '#dc2626';
      ctx.beginPath();
      ctx.arc(toMapX(actor.x), toMapY(actor.y), 2.1, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Goleiro visitante (Norte)
  ctx.fillStyle = '#0284c7';
  ctx.beginPath();
  ctx.arc(toMapX(state.goalkeeper.x), toMapY(state.goalkeeper.y), 2.6, 0, Math.PI * 2);
  ctx.fill();

  // Goleiro da casa (Sul)
  if (state.homeGoalkeeper) {
    ctx.fillStyle = '#f97316';
    ctx.beginPath();
    ctx.arc(
      toMapX(state.homeGoalkeeper.x),
      toMapY(state.homeGoalkeeper.y),
      2.6,
      0,
      Math.PI * 2,
    );
    ctx.fill();
  }

  // Jogador controlado (destaque verde-neon com contorno escuro)
  ctx.fillStyle = '#25e61e';
  ctx.beginPath();
  ctx.arc(toMapX(state.player.x), toMapY(state.player.y), 3.3, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#111827';
  ctx.lineWidth = 1;
  ctx.stroke();

  // Bola
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(toMapX(state.ball.x), toMapY(state.ball.y), 2.1, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#111827';
  ctx.lineWidth = 0.8;
  ctx.stroke();

  ctx.restore();
}

function drawSportsCallout(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  callout: FloatingCallout,
): void {
  const progress = 1 - callout.timer / callout.maxTimer;
  const alpha =
    progress < 0.14 ? progress / 0.14 : progress > 0.78 ? (1 - progress) / 0.22 : 1;

  ctx.save();
  ctx.globalAlpha = Math.max(0, Math.min(1, alpha));

  // Faixa horizontal translúcida estilo transmissão do NSS 5 (print 2)
  const bandY = Math.round(height * 0.24);
  const grad = ctx.createLinearGradient(0, bandY - 40, 0, bandY + 46);
  grad.addColorStop(0, 'rgba(255, 255, 255, 0.0)');
  grad.addColorStop(0.25, 'rgba(240, 246, 240, 0.82)');
  grad.addColorStop(0.75, 'rgba(218, 226, 218, 0.82)');
  grad.addColorStop(1, 'rgba(255, 255, 255, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, bandY - 40, width, 86);

  ctx.font = 'italic 900 40px "Barlow Condensed", "Arial Narrow", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  ctx.lineWidth = 5;
  ctx.strokeStyle = '#102412';
  ctx.strokeText(callout.text, width / 2, bandY - 4);
  ctx.fillStyle = callout.color;
  ctx.fillText(callout.text, width / 2, bandY - 4);

  if (callout.subtext) {
    ctx.font = '700 16px "Barlow Condensed", Arial, sans-serif';
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.85)';
    ctx.strokeText(callout.subtext, width / 2, bandY + 26);
    ctx.fillStyle = '#ffffff';
    ctx.fillText(callout.subtext, width / 2, bandY + 26);
  }

  ctx.restore();
}

function getIntentColor(intent: ActorDebugIntent): string {
  switch (intent) {
    case 'CARRY':
      return '#facc15';
    case 'RECEIVER':
      return '#22d3ee';
    case 'CHASE':
      return '#fb923c';
    case 'PRESS':
      return '#f87171';
    case 'TACKLE':
      return '#ef4444';
    case 'COVER':
    case 'LANE_CUT':
    case 'MAN_MARK':
      return '#38bdf8';
    case 'RUN_BOX':
    case 'RUN_DEEP':
    case 'OVERLAP':
      return '#4ade80';
    case 'TRIANGLE':
      return '#a3e635';
    case 'COMPACT':
      return '#94a3b8';
    case 'SET_PIECE':
      return '#c084fc';
    default:
      return '#cbd5e1';
  }
}

function drawTacticalDebugOverlay(
  ctx: CanvasRenderingContext2D,
  debug: TacticalDebugSnapshot,
  ppm: number,
): void {
  ctx.save();

  // 1. Vetores de intenção dos atletas de linha + linha de passe planejada do portador
  for (const actor of debug.actors) {
    const color = getIntentColor(actor.intent);

    if (actor.target) {
      const dist = Math.hypot(actor.target.x - actor.x, actor.target.y - actor.y);
      if (dist > 0.6) {
        ctx.strokeStyle = color;
        ctx.globalAlpha = actor.urgentRun ? 0.72 : 0.34;
        ctx.lineWidth = actor.urgentRun ? 0.1 : 0.065;
        ctx.setLineDash(actor.urgentRun ? [] : [0.35, 0.3]);
        ctx.beginPath();
        ctx.moveTo(actor.x, actor.y);
        ctx.lineTo(actor.target.x, actor.target.y);
        ctx.stroke();
        ctx.setLineDash([]);

        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.arc(actor.target.x, actor.target.y, actor.urgentRun ? 0.2 : 0.13, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    if (actor.intent === 'CARRY' && actor.plannedPassTarget) {
      ctx.globalAlpha = 0.92;
      ctx.strokeStyle = actor.plannedPassLob ? '#c084fc' : '#22d3ee';
      ctx.lineWidth = 0.14;
      ctx.setLineDash([0.5, 0.3]);
      ctx.beginPath();
      ctx.moveTo(actor.x, actor.y);
      ctx.lineTo(actor.plannedPassTarget.x, actor.plannedPassTarget.y);
      ctx.stroke();
      ctx.setLineDash([]);

      const midX = (actor.x + actor.plannedPassTarget.x) * 0.5;
      const midY = (actor.y + actor.plannedPassTarget.y) * 0.5;
      const pct =
        actor.plannedPassOpenness !== null
          ? `${Math.round(actor.plannedPassOpenness * 100)}%`
          : '';
      const passTag = actor.plannedPassLob ? `LOB ${pct}` : `PAS ${pct}`;
      drawWorldDebugBadge(
        ctx,
        midX,
        midY,
        ppm,
        passTag,
        actor.plannedPassLob ? '#c084fc' : '#22d3ee',
      );
    }

    // Badge de estado acima do atleta
    ctx.globalAlpha = 1;
    const tag = `${actor.role}:${actor.intent}`;
    drawWorldDebugBadge(ctx, actor.x, actor.y - 2.25, ppm, tag, color);
  }

  // 2. Diagnóstico dos dois goleiros (previsão na linha + cápsula de mergulho + estado M5)
  for (const gk of debug.goalkeepers) {
    const gkColor =
      gk.intent === 'DIVE_HIGH' || gk.intent === 'DIVE_LOW'
        ? '#38bdf8'
        : gk.intent === 'SWEEPER' || gk.intent === 'CLAIM_CROSS'
          ? '#f97316'
          : gk.intent === 'SET_READY'
            ? '#facc15'
            : gk.intent === 'HOLD'
              ? '#4ade80'
              : '#e2e8f0';

    if (gk.diveCapsule) {
      const c = gk.diveCapsule;
      ctx.globalAlpha = 0.72;
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = c.radius * 2;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(c.ax, c.ay);
      ctx.lineTo(c.bx, c.by);
      ctx.stroke();
      ctx.lineCap = 'butt';
    }

    if (gk.prediction) {
      const predY = gk.y;
      const predX = gk.prediction.x;
      ctx.globalAlpha = 0.9;
      ctx.strokeStyle = gk.prediction.onTarget ? '#f43f5e' : '#94a3b8';
      ctx.lineWidth = 0.12;
      ctx.beginPath();
      ctx.moveTo(predX - 0.35, predY - 0.35);
      ctx.lineTo(predX + 0.35, predY + 0.35);
      ctx.moveTo(predX + 0.35, predY - 0.35);
      ctx.lineTo(predX - 0.35, predY + 0.35);
      ctx.stroke();
      drawWorldDebugBadge(
        ctx,
        predX,
        predY + (gk.side === 'top' ? 1.05 : -1.05),
        ppm,
        `t=${gk.prediction.time.toFixed(2)}s z=${gk.prediction.z.toFixed(1)}m`,
        gk.prediction.onTarget ? '#fb7185' : '#cbd5e1',
      );
    }

    ctx.globalAlpha = 1;
    drawWorldDebugBadge(
      ctx,
      gk.x,
      gk.y + (gk.side === 'top' ? -1.9 : 1.7),
      ppm,
      `GK:${gk.intent}`,
      gkColor,
    );
  }

  ctx.restore();
}

function drawWorldDebugBadge(
  ctx: CanvasRenderingContext2D,
  worldX: number,
  worldY: number,
  ppm: number,
  text: string,
  accentColor: string,
): void {
  ctx.save();
  ctx.translate(worldX, worldY);
  ctx.scale(1 / ppm, 1 / ppm);
  ctx.font = '700 10px ui-monospace, SFMono-Regular, Menlo, monospace';
  const metrics = ctx.measureText(text);
  const padX = 4;
  const w = metrics.width + padX * 2;
  const h = 14;

  ctx.fillStyle = 'rgba(10, 15, 22, 0.82)';
  ctx.fillRect(-w / 2, -h / 2, w, h);
  ctx.strokeStyle = accentColor;
  ctx.lineWidth = 1;
  ctx.strokeRect(-w / 2, -h / 2, w, h);

  ctx.fillStyle = accentColor;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 0, 0.5);
  ctx.restore();
}
