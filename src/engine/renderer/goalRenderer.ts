import { type GoalBounds } from '@/engine/match/pitch';
import { type Vec2 } from '@/engine/physics/vector2';

/**
 * Constantes de projeção 2.5D ortográfica do Futbolazo:
 * - Câmera 2D ortográfica vertical inclinada olhando para o Norte (~58°).
 * - Toda altura Z em metros desloca o ponto para cima (-Y) na mesma razão em ambos os gols.
 * - Luz solar consistente (tarde ensolarada brasileira) projetando sombras para baixo-direita.
 */
export const PROJECTION_25D = {
  Z_LIFT: 0.62,
  SUN_DX: 0.62,
  SUN_DY: 0.44,
} as const;

export interface GoalRippleState {
  ripple: number;
  impactX?: number;
  time: number;
}

export interface GoalGeometry25D {
  side: 'top' | 'bottom';
  dir: -1 | 1;
  width: number;
  depth: number;
  height: number;
  /** Postes frontais (base na linha do gol e topo no travessão) */
  flb: Vec2;
  frb: Vec2;
  flt: Vec2;
  frt: Vec2;
  /** Estrutura traseira da rede (chão e barra superior recuada) */
  blb: Vec2;
  brb: Vec2;
  blt: Vec2;
  brt: Vec2;
  /** Estacas metálicas externas traseiras */
  stanchionLBase: Vec2;
  stanchionLTop: Vec2;
  stanchionRBase: Vec2;
  stanchionRTop: Vec2;
  /** Sombra projetada no gramado (chão Z = 0) */
  shadowFlt: Vec2;
  shadowFrt: Vec2;
  shadowBlt: Vec2;
  shadowBrt: Vec2;
  shadowStanchionL: Vec2;
  shadowStanchionR: Vec2;
}

/**
 * Projeta um ponto 3D (em metros do campo) para coordenadas 2D de tela (em metros).
 */
export function project25D(x: number, y: number, z: number): Vec2 {
  return {
    x,
    y: y - z * PROJECTION_25D.Z_LIFT,
  };
}

/**
 * Projeta a sombra no plano do gramado (z = 0) a partir de um ponto elevado (x, y, z).
 */
export function projectSunShadow(x: number, y: number, z: number): Vec2 {
  return {
    x: x + z * PROJECTION_25D.SUN_DX,
    y: y + z * PROJECTION_25D.SUN_DY,
  };
}

/**
 * Calcula toda a geometria 2.5D de um gol (Norte ou Sul) respeitando dimensões oficiais FIFA.
 */
export function computeGoalGeometry(goal: GoalBounds): GoalGeometry25D {
  const dir: -1 | 1 = goal.side === 'top' ? -1 : 1;
  const width = goal.rightX - goal.leftX;
  const depth = Math.abs(goal.backY - goal.lineY);
  const height = goal.height;

  // Caimento natural da parte superior da rede (estilo caixa profissional)
  const topDepth = depth * 0.82;
  const backTopHeight = height * 0.88;
  const backTopY = goal.lineY + dir * topDepth;

  // Estacas metálicas externas posicionadas levemente atrás e fora dos cantos traseiros
  const stanchionOffsetX = 0.22;
  const stanchionY = goal.backY + dir * 0.26;
  const stanchionHeight = height * 0.98;

  return {
    side: goal.side,
    dir,
    width,
    depth,
    height,
    flb: project25D(goal.leftX, goal.lineY, 0),
    frb: project25D(goal.rightX, goal.lineY, 0),
    flt: project25D(goal.leftX, goal.lineY, height),
    frt: project25D(goal.rightX, goal.lineY, height),
    blb: project25D(goal.leftX, goal.backY, 0),
    brb: project25D(goal.rightX, goal.backY, 0),
    blt: project25D(goal.leftX, backTopY, backTopHeight),
    brt: project25D(goal.rightX, backTopY, backTopHeight),
    stanchionLBase: project25D(goal.leftX - stanchionOffsetX, stanchionY, 0),
    stanchionLTop: project25D(goal.leftX - stanchionOffsetX, stanchionY, stanchionHeight),
    stanchionRBase: project25D(goal.rightX + stanchionOffsetX, stanchionY, 0),
    stanchionRTop: project25D(goal.rightX + stanchionOffsetX, stanchionY, stanchionHeight),
    shadowFlt: projectSunShadow(goal.leftX, goal.lineY, height),
    shadowFrt: projectSunShadow(goal.rightX, goal.lineY, height),
    shadowBlt: projectSunShadow(goal.leftX, backTopY, backTopHeight),
    shadowBrt: projectSunShadow(goal.rightX, backTopY, backTopHeight),
    shadowStanchionL: projectSunShadow(
      goal.leftX - stanchionOffsetX,
      stanchionY,
      stanchionHeight,
    ),
    shadowStanchionR: projectSunShadow(
      goal.rightX + stanchionOffsetX,
      stanchionY,
      stanchionHeight,
    ),
  };
}

/**
 * Calcula o deslocamento localizado (estufamento + ondulação) da rede no ponto horizontal u (0..1).
 */
export function computeNetDisplacement(
  u: number,
  impactNormX: number,
  ripple: number,
  time: number,
): number {
  if (ripple <= 0.005) return 0;
  // Atenuação suave nas bordas (0 nos postes, máximo próximo ao impacto)
  const edgePin = Math.sin(Math.PI * Math.max(0, Math.min(1, u)));
  const distFromImpact = Math.abs(u - impactNormX);
  const locality = Math.exp(-(distFromImpact * distFromImpact) / 0.14);
  const oscillation = 0.52 + 0.48 * Math.sin(time * 26 - distFromImpact * 5);
  return ripple * edgePin * (0.35 + 0.65 * locality) * oscillation * 0.48;
}

function bilerp(p00: Vec2, p10: Vec2, p11: Vec2, p01: Vec2, u: number, v: number): Vec2 {
  const topX = p00.x + (p10.x - p00.x) * u;
  const topY = p00.y + (p10.y - p00.y) * u;
  const botX = p01.x + (p11.x - p01.x) * u;
  const botY = p01.y + (p11.y - p01.y) * u;
  return {
    x: topX + (botX - topX) * v,
    y: topY + (botY - topY) * v,
  };
}

interface MeshQuadOptions {
  p00: Vec2;
  p10: Vec2;
  p11: Vec2;
  p01: Vec2;
  cols: number;
  rows: number;
  lineAlpha: number;
  fillStyle?: string;
  bulgeDirY?: number;
  bulgeAxis?: 'back' | 'roof' | 'none';
  impactNormX?: number;
  ripple?: number;
  time?: number;
}

function drawMeshQuad(ctx: CanvasRenderingContext2D, opts: MeshQuadOptions): void {
  const {
    p00,
    p10,
    p11,
    p01,
    cols,
    rows,
    lineAlpha,
    fillStyle,
    bulgeDirY = 0,
    bulgeAxis = 'none',
    impactNormX = 0.5,
    ripple = 0,
    time = 0,
  } = opts;

  const sample = (u: number, v: number): Vec2 => {
    const pt = bilerp(p00, p10, p11, p01, u, v);
    if (bulgeAxis !== 'none' && ripple > 0.005) {
      const disp = computeNetDisplacement(u, impactNormX, ripple, time);
      const vWeight =
        bulgeAxis === 'roof'
          ? v * v
          : Math.sin(Math.PI * Math.max(0, Math.min(1, v))) * 0.85 + (1 - v) * 0.25;
      pt.y += bulgeDirY * disp * vWeight;
    }
    return pt;
  };

  ctx.save();

  if (fillStyle) {
    ctx.fillStyle = fillStyle;
    ctx.beginPath();
    const steps = 8;
    for (let i = 0; i <= steps; i++) {
      const p = sample(i / steps, 0);
      if (i === 0) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    }
    for (let i = 1; i <= steps; i++) {
      const p = sample(1, i / steps);
      ctx.lineTo(p.x, p.y);
    }
    for (let i = steps - 1; i >= 0; i--) {
      const p = sample(i / steps, 1);
      ctx.lineTo(p.x, p.y);
    }
    for (let i = steps - 1; i >= 1; i--) {
      const p = sample(0, i / steps);
      ctx.lineTo(p.x, p.y);
    }
    ctx.closePath();
    ctx.fill();
  }

  const strokeGrid = (offsetX: number, offsetY: number, color: string, width: number) => {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.beginPath();

    // Fios longitudinais (colunas)
    const vSegs = bulgeAxis !== 'none' && ripple > 0.005 ? 6 : 1;
    for (let c = 0; c <= cols; c++) {
      const u = c / cols;
      for (let s = 0; s <= vSegs; s++) {
        const pt = sample(u, s / vSegs);
        if (s === 0) ctx.moveTo(pt.x + offsetX, pt.y + offsetY);
        else ctx.lineTo(pt.x + offsetX, pt.y + offsetY);
      }
    }

    // Fios transversais (linhas)
    const uSegs = bulgeAxis !== 'none' && ripple > 0.005 ? 12 : 1;
    for (let r = 0; r <= rows; r++) {
      const v = r / rows;
      for (let s = 0; s <= uSegs; s++) {
        const pt = sample(s / uSegs, v);
        if (s === 0) ctx.moveTo(pt.x + offsetX, pt.y + offsetY);
        else ctx.lineTo(pt.x + offsetX, pt.y + offsetY);
      }
    }

    ctx.stroke();
  };

  // Micro-sombra da malha para dar profundidade nítida contra o gramado claro
  strokeGrid(0.028, 0.028, `rgba(12, 24, 14, ${lineAlpha * 0.34})`, 0.048);
  // Malha branca fina principal
  strokeGrid(0, 0, `rgba(246, 250, 252, ${lineAlpha})`, 0.042);

  ctx.restore();
}

function drawGoalShadows(ctx: CanvasRenderingContext2D, geom: GoalGeometry25D): void {
  ctx.save();

  // 1. Sombra suave da malha (teto + lateral projetados no chão pela luz solar)
  ctx.fillStyle = 'rgba(10, 26, 6, 0.13)';
  ctx.beginPath();
  ctx.moveTo(geom.shadowFlt.x, geom.shadowFlt.y);
  ctx.lineTo(geom.shadowFrt.x, geom.shadowFrt.y);
  ctx.lineTo(geom.shadowBrt.x, geom.shadowBrt.y);
  ctx.lineTo(geom.shadowBlt.x, geom.shadowBlt.y);
  ctx.closePath();
  ctx.fill();

  // Lateral direita projetada na grama (cria leitura imediata de caixa 3D!)
  ctx.fillStyle = 'rgba(10, 26, 6, 0.11)';
  ctx.beginPath();
  ctx.moveTo(geom.frb.x, geom.frb.y);
  ctx.lineTo(geom.shadowFrt.x, geom.shadowFrt.y);
  ctx.lineTo(geom.shadowBrt.x, geom.shadowBrt.y);
  ctx.lineTo(geom.brb.x, geom.brb.y);
  ctx.closePath();
  ctx.fill();

  // Padrão sutil da trama da rede dentro da sombra projetada
  ctx.strokeStyle = 'rgba(8, 22, 5, 0.11)';
  ctx.lineWidth = 0.045;
  ctx.beginPath();
  for (let i = 1; i < 12; i++) {
    const u = i / 12;
    const a = bilerp(geom.shadowFlt, geom.shadowFrt, geom.shadowBrt, geom.shadowBlt, u, 0);
    const b = bilerp(geom.shadowFlt, geom.shadowFrt, geom.shadowBrt, geom.shadowBlt, u, 1);
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
  }
  for (let j = 1; j < 4; j++) {
    const v = j / 4;
    const a = bilerp(geom.shadowFlt, geom.shadowFrt, geom.shadowBrt, geom.shadowBlt, 0, v);
    const b = bilerp(geom.shadowFlt, geom.shadowFrt, geom.shadowBrt, geom.shadowBlt, 1, v);
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
  }
  ctx.stroke();

  // 2. Sombra das traves, travessão e estacas (penumbra suave + núcleo firme)
  const strokeFrameShadow = (width: number, color: string) => {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    // Poste esquerdo -> travessão -> poste direito
    ctx.moveTo(geom.flb.x, geom.flb.y);
    ctx.lineTo(geom.shadowFlt.x, geom.shadowFlt.y);
    ctx.lineTo(geom.shadowFrt.x, geom.shadowFrt.y);
    ctx.lineTo(geom.frb.x, geom.frb.y);
    // Estacas traseiras
    ctx.moveTo(geom.stanchionLBase.x, geom.stanchionLBase.y);
    ctx.lineTo(geom.shadowStanchionL.x, geom.shadowStanchionL.y);
    ctx.moveTo(geom.stanchionRBase.x, geom.stanchionRBase.y);
    ctx.lineTo(geom.shadowStanchionR.x, geom.shadowStanchionR.y);
    ctx.stroke();
  };

  strokeFrameShadow(0.28, 'rgba(10, 24, 6, 0.14)');
  strokeFrameShadow(0.14, 'rgba(10, 24, 6, 0.24)');

  // 3. Oclusão ambiental suave no chão interno da caixa do gol
  const aoGrad = ctx.createLinearGradient(0, geom.flb.y, 0, geom.blb.y);
  aoGrad.addColorStop(0, 'rgba(10, 24, 8, 0.04)');
  aoGrad.addColorStop(1, 'rgba(10, 24, 8, 0.18)');
  ctx.fillStyle = aoGrad;
  ctx.beginPath();
  ctx.moveTo(geom.flb.x, geom.flb.y);
  ctx.lineTo(geom.frb.x, geom.frb.y);
  ctx.lineTo(geom.brb.x, geom.brb.y);
  ctx.lineTo(geom.blb.x, geom.blb.y);
  ctx.closePath();
  ctx.fill();

  ctx.restore();
}

function drawRearStanchionsAndGroundBar(
  ctx: CanvasRenderingContext2D,
  geom: GoalGeometry25D,
): void {
  ctx.save();

  // Barra de ferro inferior escura fixando a rede ao gramado
  ctx.strokeStyle = '#24303c';
  ctx.lineWidth = 0.13;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(geom.flb.x, geom.flb.y);
  ctx.lineTo(geom.blb.x, geom.blb.y);
  ctx.lineTo(geom.brb.x, geom.brb.y);
  ctx.lineTo(geom.frb.x, geom.frb.y);
  ctx.stroke();

  // Estacas metálicas escuras externas (assinatura clássica de gol profissional)
  ctx.strokeStyle = '#18212b';
  ctx.lineWidth = 0.15;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(geom.stanchionLBase.x, geom.stanchionLBase.y);
  ctx.lineTo(geom.stanchionLTop.x, geom.stanchionLTop.y);
  ctx.moveTo(geom.stanchionRBase.x, geom.stanchionRBase.y);
  ctx.lineTo(geom.stanchionRTop.x, geom.stanchionRTop.y);
  ctx.stroke();

  // Destaque metálico fino nas estacas
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.55)';
  ctx.lineWidth = 0.045;
  ctx.beginPath();
  ctx.moveTo(geom.stanchionLBase.x - 0.02, geom.stanchionLBase.y);
  ctx.lineTo(geom.stanchionLTop.x - 0.02, geom.stanchionLTop.y);
  ctx.moveTo(geom.stanchionRBase.x - 0.02, geom.stanchionRBase.y);
  ctx.lineTo(geom.stanchionRTop.x - 0.02, geom.stanchionRTop.y);
  ctx.stroke();

  // Cabos tensores ligando o topo das estacas aos cantos superiores traseiros da rede
  ctx.strokeStyle = 'rgba(226, 232, 240, 0.58)';
  ctx.lineWidth = 0.045;
  ctx.beginPath();
  ctx.moveTo(geom.stanchionLTop.x, geom.stanchionLTop.y);
  ctx.lineTo(geom.blt.x, geom.blt.y);
  ctx.moveTo(geom.stanchionRTop.x, geom.stanchionRTop.y);
  ctx.lineTo(geom.brt.x, geom.brt.y);
  ctx.stroke();

  ctx.restore();
}

function drawPostCylinder(
  ctx: CanvasRenderingContext2D,
  a: Vec2,
  b: Vec2,
  thickness: number,
): void {
  ctx.save();
  ctx.lineCap = 'round';

  // Contorno suave de contato/profundidade
  ctx.strokeStyle = 'rgba(20, 30, 40, 0.62)';
  ctx.lineWidth = thickness * 1.38;
  ctx.beginPath();
  ctx.moveTo(a.x, a.y);
  ctx.lineTo(b.x, b.y);
  ctx.stroke();

  // Lado sombreado do tubo metálico
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = thickness;
  ctx.beginPath();
  ctx.moveTo(a.x, a.y);
  ctx.lineTo(b.x, b.y);
  ctx.stroke();

  // Corpo branco principal
  ctx.strokeStyle = '#f1f5f9';
  ctx.lineWidth = thickness * 0.72;
  ctx.beginPath();
  ctx.moveTo(a.x - 0.015, a.y - 0.015);
  ctx.lineTo(b.x - 0.015, b.y - 0.015);
  ctx.stroke();

  // Reflexo especular da luz solar
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = thickness * 0.34;
  ctx.beginPath();
  ctx.moveTo(a.x - 0.032, a.y - 0.032);
  ctx.lineTo(b.x - 0.032, b.y - 0.032);
  ctx.stroke();

  ctx.restore();
}

function drawPostBaseCollar(ctx: CanvasRenderingContext2D, base: Vec2): void {
  ctx.save();
  ctx.fillStyle = 'rgba(22, 32, 42, 0.55)';
  ctx.beginPath();
  ctx.ellipse(base.x, base.y + 0.02, 0.14, 0.08, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function resolveImpactNormX(goal: GoalBounds, impactX?: number): number {
  if (impactX === undefined) return 0.5;
  const w = goal.rightX - goal.leftX;
  if (w <= 0) return 0.5;
  return Math.max(0.05, Math.min(0.95, (impactX - goal.leftX) / w));
}

/**
 * Passagem TRASEIRA (desenhada ANTES dos jogadores e da bola):
 * - Sombras projetadas no gramado
 * - Oclusão interna do piso
 * - Estacas traseiras, barra de chão e (no Gol Norte) parede traseira + laterais da rede
 */
export function drawGoal25DBack(
  ctx: CanvasRenderingContext2D,
  goal: GoalBounds,
  rippleState: GoalRippleState,
): void {
  const geom = computeGoalGeometry(goal);
  const impactNormX = resolveImpactNormX(goal, rippleState.impactX);

  drawGoalShadows(ctx, geom);
  drawRearStanchionsAndGroundBar(ctx, geom);

  if (goal.side === 'top') {
    // Gol Norte: parede traseira e paredes laterais ficam ATRÁS da bola/goleiro dentro do gol
    drawMeshQuad(ctx, {
      p00: geom.blt,
      p10: geom.brt,
      p11: geom.brb,
      p01: geom.blb,
      cols: 24,
      rows: 7,
      lineAlpha: 0.64,
      fillStyle: 'rgba(18, 30, 16, 0.14)',
      bulgeDirY: geom.dir,
      bulgeAxis: 'back',
      impactNormX,
      ripple: rippleState.ripple,
      time: rippleState.time,
    });

    // Lateral esquerda
    drawMeshQuad(ctx, {
      p00: geom.flt,
      p10: geom.blt,
      p11: geom.blb,
      p01: geom.flb,
      cols: 6,
      rows: 7,
      lineAlpha: 0.56,
      fillStyle: 'rgba(18, 30, 16, 0.09)',
    });

    // Lateral direita
    drawMeshQuad(ctx, {
      p00: geom.frt,
      p10: geom.brt,
      p11: geom.brb,
      p01: geom.frb,
      cols: 6,
      rows: 7,
      lineAlpha: 0.56,
      fillStyle: 'rgba(18, 30, 16, 0.09)',
    });
  }
}

/**
 * Passagem FRONTAL (desenhada DEPOIS dos jogadores e da bola dentro do gol):
 * - Gol Norte: teto da rede, barra superior traseira, postes frontais cilíndricos e travessão.
 * - Gol Sul: postes frontais, parede traseira, laterais, teto superior da rede em destaque e travessão elevado.
 */
export function drawGoal25DFront(
  ctx: CanvasRenderingContext2D,
  goal: GoalBounds,
  rippleState: GoalRippleState,
): void {
  const geom = computeGoalGeometry(goal);
  const impactNormX = resolveImpactNormX(goal, rippleState.impactX);

  if (goal.side === 'top') {
    // Teto da rede passa POR CIMA da bola/goleiro entrando no gol
    drawMeshQuad(ctx, {
      p00: geom.flt,
      p10: geom.frt,
      p11: geom.brt,
      p01: geom.blt,
      cols: 24,
      rows: 6,
      lineAlpha: 0.68,
      fillStyle: 'rgba(244, 248, 252, 0.05)',
      bulgeDirY: geom.dir,
      bulgeAxis: 'roof',
      impactNormX,
      ripple: rippleState.ripple,
      time: rippleState.time,
    });

    // Barra superior traseira da rede
    ctx.save();
    ctx.strokeStyle = 'rgba(216, 224, 232, 0.8)';
    ctx.lineWidth = 0.085;
    ctx.beginPath();
    ctx.moveTo(geom.blt.x, geom.blt.y);
    ctx.lineTo(geom.brt.x, geom.brt.y);
    ctx.stroke();
    ctx.restore();

    // Postes frontais + travessão
    drawPostBaseCollar(ctx, geom.flb);
    drawPostBaseCollar(ctx, geom.frb);
    drawPostCylinder(ctx, geom.flb, geom.flt, 0.17);
    drawPostCylinder(ctx, geom.frb, geom.frt, 0.17);
    drawPostCylinder(ctx, geom.flt, geom.frt, 0.19);
  } else {
    // Gol Sul: vemos por cima da caixa do gol (travessão elevado sobre a pequena área + teto da rede descendo até o fundo)
    drawPostBaseCollar(ctx, geom.flb);
    drawPostBaseCollar(ctx, geom.frb);
    drawPostCylinder(ctx, geom.flb, geom.flt, 0.17);
    drawPostCylinder(ctx, geom.frb, geom.frt, 0.17);

    // Parede traseira inclinada descendo da barra superior traseira ao chão
    drawMeshQuad(ctx, {
      p00: geom.blt,
      p10: geom.brt,
      p11: geom.brb,
      p01: geom.blb,
      cols: 24,
      rows: 6,
      lineAlpha: 0.62,
      fillStyle: 'rgba(18, 30, 16, 0.14)',
      bulgeDirY: geom.dir,
      bulgeAxis: 'back',
      impactNormX,
      ripple: rippleState.ripple,
      time: rippleState.time,
    });

    // Paredes laterais em trapézio 2.5D
    drawMeshQuad(ctx, {
      p00: geom.flt,
      p10: geom.blt,
      p11: geom.blb,
      p01: geom.flb,
      cols: 6,
      rows: 6,
      lineAlpha: 0.58,
      fillStyle: 'rgba(18, 30, 16, 0.10)',
    });
    drawMeshQuad(ctx, {
      p00: geom.frt,
      p10: geom.brt,
      p11: geom.brb,
      p01: geom.frb,
      cols: 6,
      rows: 6,
      lineAlpha: 0.58,
      fillStyle: 'rgba(18, 30, 16, 0.10)',
    });

    // Teto superior da rede em destaque (a assinatura visual do Gol Sul em perspectiva top-down!)
    drawMeshQuad(ctx, {
      p00: geom.flt,
      p10: geom.frt,
      p11: geom.brt,
      p01: geom.blt,
      cols: 24,
      rows: 7,
      lineAlpha: 0.78,
      fillStyle: 'rgba(244, 248, 252, 0.09)',
      bulgeDirY: geom.dir,
      bulgeAxis: 'roof',
      impactNormX,
      ripple: rippleState.ripple,
      time: rippleState.time,
    });

    // Barra superior traseira
    ctx.save();
    ctx.strokeStyle = 'rgba(216, 224, 232, 0.82)';
    ctx.lineWidth = 0.085;
    ctx.beginPath();
    ctx.moveTo(geom.blt.x, geom.blt.y);
    ctx.lineTo(geom.brt.x, geom.brt.y);
    ctx.stroke();
    ctx.restore();

    // Travessão cilíndrico elevado no topo frontal
    drawPostCylinder(ctx, geom.flt, geom.frt, 0.19);
  }
}
