export interface GoalBounds {
  lineY: number;
  backY: number;
  leftX: number;
  rightX: number;
  height: number;
  side: 'top' | 'bottom';
}

export interface PitchConfig {
  width: number;
  height: number;
  margin: number;
  centerX: number;
  centerY: number;
  centerCircleRadius: number;
  penaltyAreaDepth: number;
  penaltyAreaWidth: number;
  goalAreaDepth: number;
  goalAreaWidth: number;
  penaltySpotDistance: number;
  goalWidth: number;
  goalDepth: number;
  goalHeight: number;
  postRadius: number;
  topGoal: GoalBounds;
  bottomGoal: GoalBounds;
}

/**
 * Dimensões oficiais FIFA em metros na orientação VERTICAL nativa (68m x 105m):
 * - Eixo X (0..68): laterais esquerda -> direita
 * - Eixo Y (0..105): gol de ataque no TOPO (y = 0) -> gol de defesa na BASE (y = 105)
 */
export const PITCH: PitchConfig = (() => {
  const width = 68;
  const height = 105;
  const centerX = width / 2;
  const centerY = height / 2;
  const goalWidth = 7.32;
  const goalDepth = 2.4;
  const goalHeight = 2.44;
  const goalLeftX = centerX - goalWidth / 2;
  const goalRightX = centerX + goalWidth / 2;

  return {
    width,
    height,
    margin: 9,
    centerX,
    centerY,
    centerCircleRadius: 9.15,
    penaltyAreaDepth: 16.5,
    penaltyAreaWidth: 40.32,
    goalAreaDepth: 5.5,
    goalAreaWidth: 18.32,
    penaltySpotDistance: 11,
    goalWidth,
    goalDepth,
    goalHeight,
    postRadius: 0.14,
    topGoal: {
      lineY: 0,
      backY: -goalDepth,
      leftX: goalLeftX,
      rightX: goalRightX,
      height: goalHeight,
      side: 'top',
    },
    bottomGoal: {
      lineY: height,
      backY: height + goalDepth,
      leftX: goalLeftX,
      rightX: goalRightX,
      height: goalHeight,
      side: 'bottom',
    },
  };
})();
