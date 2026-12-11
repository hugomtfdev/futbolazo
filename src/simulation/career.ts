import {
  ALL_CLUBS,
  DIVISION_META,
  getClubById,
  SERIES_D_CLUBS,
  type ClubDefinition,
  type LeagueDivision,
} from '@/data/brazilianLeague';
import {
  buildDivisionRosterWithClub,
  computeSeasonOutcome,
  createLeagueSeason,
  getClubFixtureForRound,
  getSeasonClubs,
  recordMatchResult,
  simulateRemainingRoundFixtures,
  type LeagueSeasonState,
  type MatchGoalRecord,
} from '@/simulation/leagueEngine';
import {
  computeSponsorMatchBonus,
  createInitialRelationships,
  getStoreItemById,
  RELATIONSHIP_META,
  type CareerRelationships,
  type RelationshipKey,
} from '@/simulation/careerLife';
import {
  getDilemmaById,
  pickWeeklyDilemma,
} from '@/simulation/dilemmas';

/**
 * Sprint 3.2/3.3 — Modelo puro de Carreira (zero DOM, zero Canvas).
 * Gerencia criação de atleta (16 anos), atributos 1–99, treinos semanais,
 * salários/bônus e fechamento de rodada integrado ao `leagueEngine`.
 */

export type PlayerPosition = 'ATA' | 'MEI' | 'VOL' | 'ZAG';

export type SkillKey =
  | 'pace'
  | 'curve'
  | 'tackling'
  | 'dribbling'
  | 'passing'
  | 'shooting'
  | 'heading';

export type PlayerSkills = Record<SkillKey, number>;

export interface PlayerAppearance {
  skinTone: string;
  skinShadow: string;
  hairColor: string;
  jerseyNumber: number;
}

export interface CareerSeasonStats {
  matchesPlayed: number;
  goals: number;
  assists: number;
  ratingSum: number;
  bestRating: number;
  wins: number;
  draws: number;
  losses: number;
}

export interface SeasonHistoryRecord {
  seasonYear: number;
  division: LeagueDivision;
  clubId: string;
  finalRank: number;
  goals: number;
  assists: number;
  avgRating: number;
  champion: boolean;
  promoted: boolean;
  relegated: boolean;
}

export interface CareerPlayer {
  name: string;
  age: number;
  position: PlayerPosition;
  appearance: PlayerAppearance;
  clubId: string;
  skills: PlayerSkills;
  energy: number;
  money: number;
  weeklyWage: number;
  fame: number;
  happiness: number;
  lifestylePct: number;
  relationships: CareerRelationships;
  inventory: string[];
  equippedBootsId: string | null;
  trophies: string[];
  careerHistory: SeasonHistoryRecord[];
  seasonStats: CareerSeasonStats;
}

export interface CareerMatchPostSummary {
  round: number;
  homeClubId: string;
  awayClubId: string;
  homeGoals: number;
  awayGoals: number;
  userGoals: number;
  userAssists: number;
  userRating: number;
  wageEarned: number;
  bonusEarned: number;
  sponsorBonus: number;
  outcome: 'V' | 'E' | 'D';
}

export interface CareerState {
  player: CareerPlayer;
  season: LeagueSeasonState;
  week: number;
  trainedThisWeek: number;
  socialActionsThisWeek: number;
  activeDilemmaId: string | null;
  lastDilemmaId: string | null;
  lastDilemmaOutcome: string | null;
  lastMatchSummary: CareerMatchPostSummary | null;
}

export const SKILL_ORDER: readonly SkillKey[] = [
  'pace',
  'curve',
  'tackling',
  'dribbling',
  'passing',
  'shooting',
  'heading',
];

export const SKILL_LABELS: Record<SkillKey, string> = {
  pace: 'Velocidade',
  curve: 'Categoria (Curva)',
  tackling: 'Desarme',
  dribbling: 'Drible',
  passing: 'Passe',
  shooting: 'Chute',
  heading: 'Cabeceio',
};

export const POSITION_LABELS: Record<PlayerPosition, string> = {
  ATA: 'Atacante',
  MEI: 'Meia-Armador',
  VOL: 'Volante',
  ZAG: 'Zagueiro',
};

export const SKIN_PRESETS = [
  { id: 'clara', label: 'Clara', skinTone: '#f1c29b', skinShadow: '#cc9469' },
  { id: 'media', label: 'Parda Clara', skinTone: '#e0a679', skinShadow: '#b87d50' },
  { id: 'morena', label: 'Morena', skinTone: '#bd8054', skinShadow: '#935c35' },
  { id: 'retinta', label: 'Negra', skinTone: '#7c4b2c', skinShadow: '#58321b' },
] as const;

export const HAIR_PRESETS = [
  { id: 'preto', label: 'Preto', color: '#1b1614' },
  { id: 'castanho', label: 'Castanho', color: '#4a2e1b' },
  { id: 'loiro', label: 'Loiro', color: '#c89b3c' },
  { id: 'descolorido', label: 'Platinado', color: '#e2e8f0' },
  { id: 'ruivo', label: 'Ruivo', color: '#9a3412' },
] as const;

export const MAX_TRAININGS_PER_WEEK = 2;
export const RECOVERY_COST = 200;
export const RECOVERY_ENERGY_GAIN = 25;

/**
 * Atributos iniciais (16 anos, Série D — OVR ~46–49 conforme docs/BALANCE.md).
 */
export function buildInitialSkills(position: PlayerPosition): PlayerSkills {
  switch (position) {
    case 'ATA':
      return {
        pace: 54,
        curve: 48,
        tackling: 32,
        dribbling: 52,
        passing: 46,
        shooting: 55,
        heading: 47,
      };
    case 'MEI':
      return {
        pace: 50,
        curve: 54,
        tackling: 38,
        dribbling: 53,
        passing: 55,
        shooting: 47,
        heading: 38,
      };
    case 'VOL':
      return {
        pace: 48,
        curve: 44,
        tackling: 54,
        dribbling: 46,
        passing: 52,
        shooting: 43,
        heading: 48,
      };
    case 'ZAG':
      return {
        pace: 46,
        curve: 38,
        tackling: 56,
        dribbling: 40,
        passing: 45,
        shooting: 38,
        heading: 55,
      };
  }
}

export function computeOverall(skills: PlayerSkills): number {
  const sum = SKILL_ORDER.reduce((acc, k) => acc + skills[k], 0);
  return Math.round(sum / SKILL_ORDER.length);
}

export function computeAverageRating(stats: CareerSeasonStats): number {
  if (stats.matchesPlayed <= 0) return 6.0;
  return Math.round((stats.ratingSum / stats.matchesPlayed) * 10) / 10;
}

export function computeMarketValue(player: CareerPlayer): number {
  const ovr = computeOverall(player.skills);
  const avgRating = computeAverageRating(player.seasonStats);
  const base = Math.max(25_000, Math.round((ovr - 30) * 3_500));
  const fameMult = 1 + player.fame * 0.012;
  const formMult = 0.85 + Math.max(0, avgRating - 5.5) * 0.14;
  return Math.round((base * fameMult * formMult) / 1_000) * 1_000;
}

export function formatBrl(value: number): string {
  if (value >= 1_000_000) {
    return `R$ ${(value / 1_000_000).toFixed(2).replace('.', ',')}M`;
  }
  if (value >= 100_000) {
    return `R$ ${Math.round(value / 1_000)}K`;
  }
  return `R$ ${value.toLocaleString('pt-BR')}`;
}

export function createCareer(input: {
  name: string;
  position: PlayerPosition;
  clubId: string;
  appearance: PlayerAppearance;
  seed?: number;
  clubs?: readonly ClubDefinition[];
}): CareerState {
  const clubs = input.clubs ?? SERIES_D_CLUBS;
  const club = getClubById(input.clubId, clubs) ?? clubs[0];
  const cleanName = input.name.trim() || 'Promessa BR';

  return {
    player: {
      name: cleanName,
      age: 16,
      position: input.position,
      appearance: {
        ...input.appearance,
        jerseyNumber: Math.max(1, Math.min(99, Math.floor(input.appearance.jerseyNumber))),
      },
      clubId: club.id,
      skills: buildInitialSkills(input.position),
      energy: 100,
      money: 1_500,
      weeklyWage: 450,
      fame: 12,
      happiness: 84,
      lifestylePct: 20,
      relationships: createInitialRelationships(),
      inventory: [],
      equippedBootsId: null,
      trophies: [],
      careerHistory: [],
      seasonStats: {
        matchesPlayed: 0,
        goals: 0,
        assists: 0,
        ratingSum: 0,
        bestRating: 6.0,
        wins: 0,
        draws: 0,
        losses: 0,
      },
    },
    season: createLeagueSeason(clubs, 2026, input.seed ?? 2026),
    week: 1,
    trainedThisWeek: 0,
    socialActionsThisWeek: 0,
    activeDilemmaId: pickWeeklyDilemma(1, input.seed ?? 2026, null).id,
    lastDilemmaId: null,
    lastDilemmaOutcome: null,
    lastMatchSummary: null,
  };
}

/** Migra saves antigos da Sprint 3 garantindo todos os campos da Sprint 4. */
export function normalizeCareerState(raw: CareerState): CareerState {
  return {
    ...raw,
    socialActionsThisWeek: raw.socialActionsThisWeek ?? 0,
    activeDilemmaId:
      raw.activeDilemmaId === undefined ? null : raw.activeDilemmaId,
    lastDilemmaId: raw.lastDilemmaId ?? null,
    lastDilemmaOutcome: raw.lastDilemmaOutcome ?? null,
    player: {
      ...raw.player,
      lifestylePct: raw.player.lifestylePct ?? 20,
      relationships: raw.player.relationships ?? createInitialRelationships(),
      inventory: Array.isArray(raw.player.inventory) ? raw.player.inventory : [],
      equippedBootsId: raw.player.equippedBootsId ?? null,
      trophies: Array.isArray(raw.player.trophies) ? raw.player.trophies : [],
      careerHistory: Array.isArray(raw.player.careerHistory)
        ? raw.player.careerHistory
        : [],
    },
    lastMatchSummary: raw.lastMatchSummary
      ? {
          ...raw.lastMatchSummary,
          sponsorBonus: raw.lastMatchSummary.sponsorBonus ?? 0,
        }
      : null,
  };
}

/** Retorna os atributos efetivos em campo somando bônus das chuteiras equipadas. */
export function getEffectiveMatchSkills(player: CareerPlayer): PlayerSkills {
  const out: PlayerSkills = { ...player.skills };
  if (!player.equippedBootsId) return out;
  const item = getStoreItemById(player.equippedBootsId);
  if (!item?.skillBonuses) return out;
  for (const key of SKILL_ORDER) {
    const bonus = item.skillBonuses[key] ?? 0;
    if (bonus !== 0) {
      out[key] = Math.max(1, Math.min(99, out[key] + bonus));
    }
  }
  return out;
}

/**
 * Curva progressiva de evolução (docs/BALANCE.md):
 * ganhar pontos fica progressivamente mais caro em energia acima de 62, 75 e 85.
 */
export function getTrainingSpec(currentSkill: number): {
  energyCost: number;
  gain: number;
} {
  if (currentSkill < 62) return { energyCost: 20, gain: 2 };
  if (currentSkill < 75) return { energyCost: 22, gain: 1 };
  if (currentSkill < 85) return { energyCost: 28, gain: 1 };
  return { energyCost: 35, gain: 1 };
}

export function trainPlayerSkill(
  career: CareerState,
  skill: SkillKey,
): { career: CareerState; trained: boolean; gain: number; reason?: string } {
  if (career.trainedThisWeek >= MAX_TRAININGS_PER_WEEK) {
    return {
      career,
      trained: false,
      gain: 0,
      reason: `Limite de ${MAX_TRAININGS_PER_WEEK} treinos por semana atingido.`,
    };
  }

  const currentVal = career.player.skills[skill];
  if (currentVal >= 99) {
    return {
      career,
      trained: false,
      gain: 0,
      reason: 'Atributo já atingiu o nível máximo (99).',
    };
  }

  const spec = getTrainingSpec(currentVal);
  if (career.player.energy < spec.energyCost) {
    return {
      career,
      trained: false,
      gain: 0,
      reason: `Energia insuficiente (precisa de ${spec.energyCost}%).`,
    };
  }

  const nextVal = Math.min(99, currentVal + spec.gain);
  const actualGain = nextVal - currentVal;

  return {
    trained: true,
    gain: actualGain,
    career: {
      ...career,
      trainedThisWeek: career.trainedThisWeek + 1,
      player: {
        ...career.player,
        energy: Math.max(0, career.player.energy - spec.energyCost),
        skills: {
          ...career.player.skills,
          [skill]: nextVal,
        },
      },
    },
  };
}

export function buyRecoverySession(career: CareerState): {
  career: CareerState;
  ok: boolean;
  reason?: string;
} {
  if (career.player.energy >= 100) {
    return { career, ok: false, reason: 'Energia já está em 100%.' };
  }
  if (career.player.money < RECOVERY_COST) {
    return {
      career,
      ok: false,
      reason: `Saldo insuficiente (precisa de ${formatBrl(RECOVERY_COST)}).`,
    };
  }
  return {
    ok: true,
    career: {
      ...career,
      player: {
        ...career.player,
        money: career.player.money - RECOVERY_COST,
        energy: Math.min(100, career.player.energy + RECOVERY_ENERGY_GAIN),
      },
    },
  };
}

export interface CareerMatchOutcomeInput {
  fixtureId: string;
  homeGoals: number;
  awayGoals: number;
  userGoals: number;
  userAssists: number;
  userRating: number;
}

/**
 * Conclui a partida oficial da rodada da carreira:
 * 1. Registra o placar e os gols (do usuário + companheiros/adversários) no calendário
 * 2. Simula automaticamente os outros 7 jogos da rodada
 * 3. Atualiza estatísticas, fama, felicidade, paga salário + bônus e avança a semana
 */
export function completeCareerMatch(
  career: CareerState,
  input: CareerMatchOutcomeInput,
  clubs?: readonly ClubDefinition[],
): CareerState {
  const { player, season } = career;
  const activeClubs = clubs ?? getSeasonClubs(season);
  const fixture =
    season.fixtures.find((f) => f.id === input.fixtureId) ??
    getClubFixtureForRound(season, player.clubId, season.currentRound);

  if (!fixture) {
    return career;
  }

  const userIsHome = fixture.homeClubId === player.clubId;
  const homeClub = getClubById(fixture.homeClubId, activeClubs) ?? activeClubs[0];
  const awayClub = getClubById(fixture.awayClubId, activeClubs) ?? activeClubs[1];

  const userClubGoals = userIsHome ? input.homeGoals : input.awayGoals;
  const oppClubGoals = userIsHome ? input.awayGoals : input.homeGoals;
  const clampedUserGoals = Math.max(0, Math.min(userClubGoals, input.userGoals));

  const goalScorers: MatchGoalRecord[] = [];
  for (let i = 0; i < clampedUserGoals; i++) {
    goalScorers.push({
      playerName: player.name,
      clubId: player.clubId,
      minute: Math.min(90, 15 + i * 24),
      isUser: true,
    });
  }

  const userClub = userIsHome ? homeClub : awayClub;
  const oppClub = userIsHome ? awayClub : homeClub;

  for (let i = clampedUserGoals; i < userClubGoals; i++) {
    goalScorers.push({
      playerName: userClub.keyScorers[i % userClub.keyScorers.length],
      clubId: userClub.id,
      minute: Math.min(90, 22 + i * 19),
    });
  }
  for (let i = 0; i < oppClubGoals; i++) {
    goalScorers.push({
      playerName: oppClub.keyScorers[i % oppClub.keyScorers.length],
      clubId: oppClub.id,
      minute: Math.min(90, 18 + i * 23),
    });
  }

  let nextSeason = recordMatchResult(season, fixture.id, {
    homeGoals: input.homeGoals,
    awayGoals: input.awayGoals,
    goalScorers,
  });
  nextSeason = simulateRemainingRoundFixtures(
    nextSeason,
    fixture.round,
    activeClubs,
  );

  const outcome: 'V' | 'E' | 'D' =
    userClubGoals > oppClubGoals
      ? 'V'
      : userClubGoals < oppClubGoals
        ? 'D'
        : 'E';

  const bonusEarned =
    clampedUserGoals * 200 +
    Math.max(0, input.userAssists) * 120 +
    (outcome === 'V' ? 250 : outcome === 'E' ? 80 : 0) +
    (input.userRating >= 7.5 ? 150 : 0);
  const sponsorBonus = computeSponsorMatchBonus(player.relationships?.sponsor ?? 35);
  const wageEarned = player.weeklyWage;

  const fameDelta =
    (input.userRating >= 7.5 ? 3 : input.userRating >= 6.5 ? 1 : -1) +
    clampedUserGoals;
  const happinessDelta =
    (outcome === 'V' ? 4 : outcome === 'D' ? -3 : 1) +
    (input.userRating >= 7.0 ? 2 : -1);

  const rel = player.relationships ?? createInitialRelationships();
  const clampRel = (v: number) => Math.max(0, Math.min(100, Math.round(v)));
  const ratingDelta = input.userRating >= 7.5 ? 4 : input.userRating >= 6.4 ? 1 : -3;
  const nextRelationships: CareerRelationships = {
    coach: clampRel(
      rel.coach + ratingDelta + (outcome === 'V' ? 2 : outcome === 'D' ? -1 : 0),
    ),
    teammates: clampRel(
      rel.teammates +
        (input.userAssists > 0 ? 3 : 0) +
        (input.userRating >= 6.5 ? 1 : -2) +
        (outcome === 'V' ? 2 : 0),
    ),
    fans: clampRel(
      rel.fans +
        clampedUserGoals * 3 +
        (outcome === 'V' ? 2 : outcome === 'D' ? -2 : 0),
    ),
    partner: clampRel(rel.partner + (outcome === 'V' ? 1 : -1)),
    sponsor: clampRel(
      rel.sponsor +
        (input.userRating >= 7.2 ? 3 : input.userRating >= 6.0 ? 1 : -2) +
        clampedUserGoals,
    ),
  };

  const nextStats: CareerSeasonStats = {
    matchesPlayed: player.seasonStats.matchesPlayed + 1,
    goals: player.seasonStats.goals + clampedUserGoals,
    assists: player.seasonStats.assists + Math.max(0, input.userAssists),
    ratingSum: player.seasonStats.ratingSum + input.userRating,
    bestRating: Math.max(player.seasonStats.bestRating, input.userRating),
    wins: player.seasonStats.wins + (outcome === 'V' ? 1 : 0),
    draws: player.seasonStats.draws + (outcome === 'E' ? 1 : 0),
    losses: player.seasonStats.losses + (outcome === 'D' ? 1 : 0),
  };

  // Desgaste da partida + descanso até a semana seguinte
  const nextEnergy = Math.max(55, Math.min(100, player.energy - 18 + 38));

  return {
    player: {
      ...player,
      energy: nextEnergy,
      money: player.money + wageEarned + bonusEarned + sponsorBonus,
      fame: Math.max(1, Math.min(100, player.fame + fameDelta)),
      happiness: Math.max(10, Math.min(100, player.happiness + happinessDelta)),
      relationships: nextRelationships,
      seasonStats: nextStats,
    },
    season: nextSeason,
    week: career.week + 1,
    trainedThisWeek: 0,
    socialActionsThisWeek: 0,
    activeDilemmaId: nextSeason.finished
      ? null
      : pickWeeklyDilemma(
          career.week + 1,
          fixture.round * 31 + player.age,
          career.lastDilemmaId ?? career.activeDilemmaId,
        ).id,
    lastDilemmaId: career.lastDilemmaId ?? career.activeDilemmaId,
    lastDilemmaOutcome: null,
    lastMatchSummary: {
      round: fixture.round,
      homeClubId: fixture.homeClubId,
      awayClubId: fixture.awayClubId,
      homeGoals: input.homeGoals,
      awayGoals: input.awayGoals,
      userGoals: clampedUserGoals,
      userAssists: Math.max(0, input.userAssists),
      userRating: Math.round(input.userRating * 10) / 10,
      wageEarned,
      bonusEarned,
      sponsorBonus,
      outcome,
    },
  };
}

export const MAX_SOCIAL_ACTIONS_PER_WEEK = 2;

export function interactWithRelationship(
  career: CareerState,
  key: RelationshipKey,
): { career: CareerState; ok: boolean; delta: number; reason?: string } {
  if ((career.socialActionsThisWeek ?? 0) >= MAX_SOCIAL_ACTIONS_PER_WEEK) {
    return {
      career,
      ok: false,
      delta: 0,
      reason: `Limite de ${MAX_SOCIAL_ACTIONS_PER_WEEK} ações sociais por semana atingido.`,
    };
  }
  const meta = RELATIONSHIP_META[key];
  if (career.player.money < meta.actionCost) {
    return {
      career,
      ok: false,
      delta: 0,
      reason: `Saldo insuficiente (precisa de ${formatBrl(meta.actionCost)}).`,
    };
  }
  if (career.player.energy < meta.actionEnergy) {
    return {
      career,
      ok: false,
      delta: 0,
      reason: `Energia insuficiente (precisa de ${meta.actionEnergy}%).`,
    };
  }

  const rel = career.player.relationships ?? createInitialRelationships();
  const prev = rel[key];
  if (prev >= 100) {
    return {
      career,
      ok: false,
      delta: 0,
      reason: `Relacionamento com ${meta.label} já está no máximo (100%).`,
    };
  }

  const nextVal = Math.min(100, prev + meta.actionGain);
  return {
    ok: true,
    delta: nextVal - prev,
    career: {
      ...career,
      socialActionsThisWeek: (career.socialActionsThisWeek ?? 0) + 1,
      player: {
        ...career.player,
        money: career.player.money - meta.actionCost,
        energy: Math.max(0, career.player.energy - meta.actionEnergy),
        happiness:
          key === 'partner'
            ? Math.min(100, career.player.happiness + 4)
            : career.player.happiness,
        relationships: {
          ...rel,
          [key]: nextVal,
        },
      },
    },
  };
}

export function purchaseStoreItem(
  career: CareerState,
  itemId: string,
): { career: CareerState; ok: boolean; reason?: string } {
  const item = getStoreItemById(itemId);
  if (!item) {
    return { career, ok: false, reason: 'Item não encontrado.' };
  }
  const owned = career.player.inventory ?? [];
  if (!item.consumable && owned.includes(item.id)) {
    return { career, ok: false, reason: 'Você já possui este item.' };
  }
  if (career.player.money < item.price) {
    return {
      career,
      ok: false,
      reason: `Saldo insuficiente (precisa de ${formatBrl(item.price)}).`,
    };
  }

  const rel = career.player.relationships ?? createInitialRelationships();
  const nextInventory = item.consumable ? owned : [...owned, item.id];
  const nextEquipped =
    item.category === 'boots' ? item.id : career.player.equippedBootsId;

  return {
    ok: true,
    career: {
      ...career,
      player: {
        ...career.player,
        money: career.player.money - item.price,
        energy: Math.min(100, career.player.energy + (item.energyGain ?? 0)),
        happiness: Math.min(
          100,
          career.player.happiness + (item.happinessGain ?? 0),
        ),
        lifestylePct: Math.min(
          100,
          (career.player.lifestylePct ?? 20) + (item.lifestyleGain ?? 0),
        ),
        relationships: {
          ...rel,
          partner: Math.min(100, rel.partner + (item.partnerGain ?? 0)),
          fans: Math.min(100, rel.fans + (item.fansGain ?? 0)),
        },
        inventory: nextInventory,
        equippedBootsId: nextEquipped,
      },
    },
  };
}

export function equipBootsItem(
  career: CareerState,
  bootsId: string,
): { career: CareerState; ok: boolean; reason?: string } {
  const item = getStoreItemById(bootsId);
  if (!item || item.category !== 'boots') {
    return { career, ok: false, reason: 'Chuteira inválida.' };
  }
  if (!(career.player.inventory ?? []).includes(bootsId)) {
    return { career, ok: false, reason: 'Você ainda não comprou esta chuteira.' };
  }
  return {
    ok: true,
    career: {
      ...career,
      player: {
        ...career.player,
        equippedBootsId: bootsId,
      },
    },
  };
}

export function resolveWeeklyDilemma(
  career: CareerState,
  choiceId: string,
): { career: CareerState; ok: boolean; outcomeText?: string; reason?: string } {
  if (!career.activeDilemmaId) {
    return { career, ok: false, reason: 'Nenhum dilema pendente nesta semana.' };
  }
  const dilemma = getDilemmaById(career.activeDilemmaId);
  if (!dilemma) {
    return {
      ok: false,
      reason: 'Dilema inválido.',
      career: { ...career, activeDilemmaId: null },
    };
  }
  const choice = dilemma.choices.find((c) => c.id === choiceId);
  if (!choice) {
    return { career, ok: false, reason: 'Opção não encontrada.' };
  }

  const eff = choice.effects;
  const rel = career.player.relationships ?? createInitialRelationships();
  const clamp100 = (v: number) => Math.max(0, Math.min(100, Math.round(v)));
  const nextRel: CareerRelationships = {
    coach: clamp100(rel.coach + (eff.relationships?.coach ?? 0)),
    teammates: clamp100(rel.teammates + (eff.relationships?.teammates ?? 0)),
    fans: clamp100(rel.fans + (eff.relationships?.fans ?? 0)),
    partner: clamp100(rel.partner + (eff.relationships?.partner ?? 0)),
    sponsor: clamp100(rel.sponsor + (eff.relationships?.sponsor ?? 0)),
  };

  return {
    ok: true,
    outcomeText: choice.outcomeText,
    career: {
      ...career,
      activeDilemmaId: null,
      lastDilemmaId: dilemma.id,
      lastDilemmaOutcome: choice.outcomeText,
      player: {
        ...career.player,
        money: Math.max(0, career.player.money + (eff.money ?? 0)),
        energy: clamp100(career.player.energy + (eff.energy ?? 0)),
        happiness: Math.max(
          10,
          Math.min(100, career.player.happiness + (eff.happiness ?? 0)),
        ),
        fame: Math.max(1, Math.min(100, career.player.fame + (eff.fame ?? 0))),
        relationships: nextRel,
      },
    },
  };
}

/**
 * Sprint 5.1 — Encerra a temporada atual, aplica acesso (G4) ou rebaixamento (Z4),
 * registra histórico/troféu, envelhece +1 ano, ajusta salário pela divisão e gera nova temporada.
 */
export function startNextSeason(
  career: CareerState,
  targetClubId?: string,
  targetDivisionOverride?: LeagueDivision,
): CareerState {
  const { player, season } = career;
  const outcome = computeSeasonOutcome(season, player.clubId);

  const nextClubId = targetClubId ?? player.clubId;
  const nextDivision = targetDivisionOverride ?? outcome.nextDivision;
  const nextYear = season.seasonYear + 1;
  const nextRoster = buildDivisionRosterWithClub(nextDivision, nextClubId);

  const historyEntry: SeasonHistoryRecord = {
    seasonYear: season.seasonYear,
    division: season.division,
    clubId: player.clubId,
    finalRank: outcome.rank,
    goals: player.seasonStats.goals,
    assists: player.seasonStats.assists,
    avgRating: computeAverageRating(player.seasonStats),
    champion: outcome.champion,
    promoted: outcome.promoted,
    relegated: outcome.relegated,
  };

  const nextTrophies = [...(player.trophies ?? [])];
  if (outcome.champion) {
    nextTrophies.push(`Campeão ${DIVISION_META[season.division].shortName} (${season.seasonYear})`);
  }

  const divWage = DIVISION_META[nextDivision].baseWeeklyWage;
  const nextWage = outcome.relegated
    ? Math.max(divWage, Math.round(player.weeklyWage * 0.85))
    : Math.max(player.weeklyWage, divWage);
  const titleBonus = outcome.champion ? divWage * 4 : outcome.promoted ? divWage * 2 : 0;

  const nextSeason = createLeagueSeason(
    nextRoster,
    nextYear,
    nextYear * 131 + nextRoster.length,
    nextDivision,
  );

  // Garante existência do clube alvo
  const clubExists = getClubById(nextClubId, ALL_CLUBS);
  const safeClubId = clubExists ? nextClubId : nextRoster[0].id;

  return {
    player: {
      ...player,
      age: player.age + 1,
      clubId: safeClubId,
      energy: 100,
      money: player.money + titleBonus,
      weeklyWage: nextWage,
      fame: Math.max(
        1,
        Math.min(
          100,
          player.fame + (outcome.champion ? 10 : outcome.promoted ? 6 : outcome.relegated ? -4 : 1),
        ),
      ),
      happiness: Math.max(
        20,
        Math.min(
          100,
          player.happiness + (outcome.champion ? 12 : outcome.promoted ? 8 : outcome.relegated ? -8 : 2),
        ),
      ),
      trophies: nextTrophies,
      careerHistory: [...(player.careerHistory ?? []), historyEntry],
      seasonStats: {
        matchesPlayed: 0,
        goals: 0,
        assists: 0,
        ratingSum: 0,
        bestRating: 6.0,
        wins: 0,
        draws: 0,
        losses: 0,
      },
    },
    season: nextSeason,
    week: career.week + 1,
    trainedThisWeek: 0,
    socialActionsThisWeek: 0,
    activeDilemmaId: pickWeeklyDilemma(career.week + 1, nextYear, career.lastDilemmaId).id,
    lastDilemmaId: career.lastDilemmaId,
    lastDilemmaOutcome: null,
    lastMatchSummary: null,
  };
}
