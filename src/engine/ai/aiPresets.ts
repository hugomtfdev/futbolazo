import { DEFAULT_AI_PROFILE, type AiTuningProfile } from '@/engine/ai/aiProfile';

/**
 * M6 — Presets de IA por divisão (Série D → Série A) e por estilo tático.
 * Derivam de um perfil-base (padrão: o treinado pelo evolutivo) e são puramente paramétricos,
 * prontos para a Sprint 3 (clubes fictícios da liga).
 */

export type LeagueTier = 'D' | 'C' | 'B' | 'A';
export type TacticalStyle = 'balanced' | 'possession' | 'counter' | 'direct' | 'press';

interface TierSpec {
  gkReactionDelaySec: number;
  gkMaxDiveSpeed: number;
  gkReachScale: number;
  gkCurveReadFactor: number;
  passSafetyMarginSec: number;
  tackleAggression: number;
  shootWeight: number;
}

const TIERS: Record<LeagueTier, TierSpec> = {
  D: { gkReactionDelaySec: 0.34, gkMaxDiveSpeed: 3.5, gkReachScale: 0.8, gkCurveReadFactor: 0.36, passSafetyMarginSec: 0.02, tackleAggression: 0.78, shootWeight: 1.55 },
  C: { gkReactionDelaySec: 0.31, gkMaxDiveSpeed: 3.8, gkReachScale: 0.83, gkCurveReadFactor: 0.4, passSafetyMarginSec: 0.04, tackleAggression: 0.88, shootWeight: 1.7 },
  B: { gkReactionDelaySec: 0.28, gkMaxDiveSpeed: 4.05, gkReachScale: 0.86, gkCurveReadFactor: 0.45, passSafetyMarginSec: 0.06, tackleAggression: 0.98, shootWeight: 1.8 },
  A: { gkReactionDelaySec: 0.245, gkMaxDiveSpeed: 4.4, gkReachScale: 0.9, gkCurveReadFactor: 0.52, passSafetyMarginSec: 0.09, tackleAggression: 1.08, shootWeight: 1.9 },
};

const STYLES: Record<TacticalStyle, Partial<AiTuningProfile>> = {
  balanced: {},
  possession: { shortPassWeight: 1.25, carrySpaceWeight: 0.95, throughPassWeight: 0.95, crossWeight: 0.9, defensiveLineShift: 2 },
  counter: { throughPassWeight: 1.45, carrySpaceWeight: 1.4, shortPassWeight: 0.8, defensiveLineShift: -3 },
  direct: { crossWeight: 1.55, switchPlayWeight: 1.1, throughPassWeight: 1.3, shortPassWeight: 0.78, maxShotDistance: 28 },
  press: { tackleAggression: 1.28, pressureRadius: 3.8, defensiveLineShift: 4, passSafetyMarginSec: 0.04 },
};

export function buildPresetProfile(
  tier: LeagueTier,
  style: TacticalStyle = 'balanced',
  base: AiTuningProfile = DEFAULT_AI_PROFILE,
): AiTuningProfile {
  const t = TIERS[tier];
  return {
    ...base,
    ...t,
    // O estilo ajusta sobre o tier; tackleAggression/passSafety do estilo (press) prevalecem
    ...STYLES[style],
    name: `serie-${tier.toLowerCase()}-${style}`,
  };
}

export const ALL_TIERS: readonly LeagueTier[] = ['D', 'C', 'B', 'A'];
export const ALL_STYLES: readonly TacticalStyle[] = [
  'balanced',
  'possession',
  'counter',
  'direct',
  'press',
];
