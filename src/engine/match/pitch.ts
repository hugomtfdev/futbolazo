export interface GoalBounds {
  lineX: number;
  backX: number;
  topY: number;
  bottomY: number;
  height: number;
  side: 'left' | 'right';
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
  leftGoal: GoalBounds;
  rightGoal: GoalBounds;
}

/**
 * Dimensões oficiais FIFA em metros (105m x 68m).
 * Origem (0, 0) fica no canto superior esquerdo do gramado jogável.
 */
export const PITCH: PitchConfig = (() => {
  const width = 105;
  const height = 68;
  const centerX = width / 2;
  const centerY = height / 2;
  const goalWidth = 7.32;
  const goalDepth = 2.4;
  const goalHeight = 2.44;
  const goalTopY = centerY - goalWidth / 2;
  const goalBottomY = centerY + goalWidth / 2;

  return {
    width,
    height,
    margin: 7,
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
    leftGoal: {
      lineX: 0,
      backX: -goalDepth,
      topY: goalTopY,
      bottomY: goalBottomY,
      height: goalHeight,
      side: 'left',
    },
    rightGoal: {
      lineX: width,
      backX: width + goalDepth,
      topY: goalTopY,
      bottomY: goalBottomY,
      height: goalHeight,
      side: 'right',
    },
  };
})();
