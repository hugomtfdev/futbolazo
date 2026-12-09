/**
 * Perfil parametrizado da IA 3.0 (M4) — preparado para otimização evolutiva/auto-tuning na M6
 * e geração de estilos/dificuldades de clubes brasileiros (Série D → Série A).
 */
export interface AiTuningProfile {
  name: string;
  /** Tempo mínimo de comprometimento com uma intenção de condução/drible antes de trocar (s) */
  carryCommitMinSec: number;
  /** Tempo máximo de condução livre antes de reavaliar passe mesmo em espaço aberto (s) */
  carryCommitMaxSec: number;
  /** Margem de histerese: nova ação precisa vencer a atual por essa margem para trocar */
  utilityHysteresis: number;
  /** Peso da utilidade de conduzir quando há espaço aberto à frente */
  carrySpaceWeight: number;
  /** Peso de passes progressivos/enfiadas em profundidade */
  throughPassWeight: number;
  /** Peso de passes curtos de controle/triangulação */
  shortPassWeight: number;
  /** Peso de inversões de jogo (switch play) para o lado oposto livre */
  switchPlayWeight: number;
  /** Peso de cruzamentos a partir dos corredores laterais no último terço */
  crossWeight: number;
  /** Peso da finalização ao gol */
  shootWeight: number;
  /** Distância máxima de finalização considerada pela IA (m) */
  maxShotDistance: number;
  /** Distância a partir da qual o portador sente pressão forte (m) */
  pressureRadius: number;
  /** Margem de segurança TTI (segundos) exigida para um passe rasteiro ser considerado seguro */
  passSafetyMarginSec: number;
  /** Intensidade de força aplicada nos passes (1.0 = física real padrão; 0.85..1.15) */
  passPowerScale: number;
  /** Agressividade do gatilho de bote defensivo (0.5 = paciente, 1.4 = agressivo) */
  tackleAggression: number;
  /** Altura base da linha defensiva sem posse (-6 = bloco baixo, +6 = pressão alta) */
  defensiveLineShift: number;
  /** Bônus de utilidade para priorizar passes ao atleta controlado pelo usuário (#9) */
  userPassPriorityBonus: number;
  /** M5: Atraso humano de reação do goleiro após o chute sair do pé (s) */
  gkReactionDelaySec: number;
  /** M5: Fração de leitura da curva Magnus pelo goleiro (0.35..0.85) */
  gkCurveReadFactor: number;
  /** M5: Velocidade máxima lateral de mergulho do goleiro (m/s) */
  gkMaxDiveSpeed: number;
  /** M5: Fator de alcance da hitbox de defesa do goleiro (0.8..1.15) */
  gkReachScale: number;
}

export const DEFAULT_AI_PROFILE: AiTuningProfile = {
  name: 'arcade-balanced-v4-evo',
  carryCommitMinSec: 1.033,
  carryCommitMaxSec: 2.672,
  utilityHysteresis: 0.153,
  carrySpaceWeight: 1.257,
  throughPassWeight: 1.347,
  shortPassWeight: 0.854,
  switchPlayWeight: 0.62,
  crossWeight: 1.309,
  shootWeight: 1.508,
  maxShotDistance: 28.147,
  pressureRadius: 2.619,
  passSafetyMarginSec: 0.064,
  passPowerScale: 1.0,
  tackleAggression: 0.697,
  defensiveLineShift: -0.6,
  userPassPriorityBonus: 0.28,
  gkReactionDelaySec: 0.275,
  gkCurveReadFactor: 0.44,
  gkMaxDiveSpeed: 4.02,
  gkReachScale: 0.85,
};
