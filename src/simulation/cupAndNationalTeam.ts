import {
  ALL_CLUBS,
  getClubById,
  getClubDivision,
  getClubsByDivision,
  type ClubDefinition,
} from '@/data/brazilianLeague';
import { type TacticalStyle } from '@/engine/ai/aiPresets';

/**
 * Sprint 5.3 — Motor puro da Copa Nacional (mata-mata 16 clubes)
 * e Convocação para a Seleção Brasileira (Sub-20 / Principal).
 * Zero DOM, zero Canvas, determinístico por seed.
 */

export type CupStageId = 'round_of_16' | 'quarter_finals' | 'semi_finals' | 'final';

export interface CupMatch {
  id: string;
  stage: CupStageId;
  homeClubId: string;
  awayClubId: string;
  played: boolean;
  homeGoals: number;
  awayGoals: number;
  penalties?: { home: number; away: number };
  winnerClubId: string | null;
}

export interface NationalCupState {
  seasonYear: number;
  currentStage: CupStageId;
  /** Rodadas mínimas da liga para liberar cada fase da Copa */
  matches: CupMatch[];
  userEliminated: boolean;
  championClubId: string | null;
  finished: boolean;
  /** Estatísticas individuais do atleta na Copa desta temporada */
  userMatches: number;
  userGoals: number;
  userAssists: number;
}

export type NationalSquadLevel = 'sub20' | 'principal';

export interface NationalOpponent {
  id: string;
  name: string;
  shortName: string;
  primaryColor: string;
  secondaryColor: string;
  shortsColor: string;
  socksColor: string;
  overall: number;
  tacticalStyle: TacticalStyle;
}

export interface NationalCallUp {
  id: string;
  seasonYear: number;
  roundTriggered: number;
  squadLevel: NationalSquadLevel;
  competitionLabel: string;
  opponent: NationalOpponent;
  played: boolean;
}

export interface NationalTeamState {
  caps: number;
  goals: number;
  assists: number;
  wins: number;
  lastCallUpRound: number;
  pendingCallUp: NationalCallUp | null;
}

export const BRAZIL_NATIONAL_TEAM: NationalOpponent = {
  id: 'sel-brasil',
  name: 'Seleção Brasileira',
  shortName: 'BRA',
  primaryColor: '#facc15',
  secondaryColor: '#15803d',
  shortsColor: '#1d4ed8',
  socksColor: '#f8fafc',
  overall: 84,
  tacticalStyle: 'balanced',
};

export const INTERNATIONAL_OPPONENTS: readonly NationalOpponent[] = [
  {
    id: 'sel-albiceleste',
    name: 'Seleção Albiceleste',
    shortName: 'ALB',
    primaryColor: '#38bdf8',
    secondaryColor: '#0f172a',
    shortsColor: '#0f172a',
    socksColor: '#f8fafc',
    overall: 83,
    tacticalStyle: 'possession',
  },
  {
    id: 'sel-celeste',
    name: 'Celeste Oriental',
    shortName: 'CEL',
    primaryColor: '#0284c7',
    secondaryColor: '#f8fafc',
    shortsColor: '#111827',
    socksColor: '#111827',
    overall: 79,
    tacticalStyle: 'press',
  },
  {
    id: 'sel-cafeteros',
    name: 'Seleção Cafetera',
    shortName: 'CAF',
    primaryColor: '#eab308',
    secondaryColor: '#1e3a8a',
    shortsColor: '#1e3a8a',
    socksColor: '#dc2626',
    overall: 76,
    tacticalStyle: 'counter',
  },
  {
    id: 'sel-roja-sul',
    name: 'La Roja Andina',
    shortName: 'AND',
    primaryColor: '#dc2626',
    secondaryColor: '#f8fafc',
    shortsColor: '#1d4ed8',
    socksColor: '#f8fafc',
    overall: 74,
    tacticalStyle: 'direct',
  },
  {
    id: 'sel-furia',
    name: 'Fúria Ibérica',
    shortName: 'IBE',
    primaryColor: '#b91c1c',
    secondaryColor: '#facc15',
    shortsColor: '#1e3a8a',
    socksColor: '#1e3a8a',
    overall: 82,
    tacticalStyle: 'possession',
  },
  {
    id: 'sel-azzurra',
    name: 'Squadra Azzurra',
    shortName: 'AZZ',
    primaryColor: '#1d4ed8',
    secondaryColor: '#f8fafc',
    shortsColor: '#f8fafc',
    socksColor: '#1d4ed8',
    overall: 80,
    tacticalStyle: 'balanced',
  },
];

export const CUP_STAGE_ORDER: readonly CupStageId[] = [
  'round_of_16',
  'quarter_finals',
  'semi_finals',
  'final',
];

export const CUP_STAGE_LABELS: Record<CupStageId, string> = {
  round_of_16: 'Oitavas de Final',
  quarter_finals: 'Quartas de Final',
  semi_finals: 'Semifinal',
  final: 'Grande Final',
};

export const CUP_STAGE_UNLOCK_ROUND: Record<CupStageId, number> = {
  round_of_16: 5,
  quarter_finals: 12,
  semi_finals: 19,
  final: 26,
};

export const CUP_STAGE_PRIZE: Record<CupStageId, number> = {
  round_of_16: 600,
  quarter_finals: 1_200,
  semi_finals: 2_500,
  final: 6_000,
};

export const FIFA_CALLUP_ROUNDS: readonly number[] = [10, 22];

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function simulateCupScore(
  home: ClubDefinition,
  away: ClubDefinition,
  rng: () => number,
): { homeGoals: number; awayGoals: number; penalties?: { home: number; away: number }; winnerClubId: string } {
  const diff = (home.overall - away.overall) / 22;
  const homeExpected = Math.max(0.35, Math.min(3.2, 1.35 + diff * 0.85));
  const awayExpected = Math.max(0.3, Math.min(3.0, 1.1 - diff * 0.75));

  const sampleGoals = (lambda: number) => {
    let g = 0;
    for (let i = 0; i < 5; i++) {
      if (rng() < lambda / 3.4) g++;
    }
    return g;
  };

  const homeGoals = sampleGoals(homeExpected);
  const awayGoals = sampleGoals(awayExpected);

  if (homeGoals !== awayGoals) {
    return {
      homeGoals,
      awayGoals,
      winnerClubId: homeGoals > awayGoals ? home.id : away.id,
    };
  }

  // Empate no tempo normal -> decisão por pênaltis
  let pHome = 3 + Math.floor(rng() * 3);
  let pAway = 3 + Math.floor(rng() * 3);
  if (pHome === pAway) {
    if (rng() + diff * 0.15 >= 0.5) pHome++;
    else pAway++;
  }
  return {
    homeGoals,
    awayGoals,
    penalties: { home: pHome, away: pAway },
    winnerClubId: pHome > pAway ? home.id : away.id,
  };
}

/**
 * Cria a chave da Copa Nacional (16 clubes misturando Séries A, B, C e D),
 * garantindo a presença do clube do usuário nas Oitavas de Final.
 */
export function createNationalCup(
  seasonYear: number,
  userClubId: string,
  seed = seasonYear * 911,
): NationalCupState {
  const rng = mulberry32(seed);
  const pickedIds = new Set<string>([userClubId]);
  const participants: ClubDefinition[] = [];

  const userClub = getClubById(userClubId, ALL_CLUBS) ?? ALL_CLUBS[0];
  participants.push(userClub);

  // Seleciona 4 clubes da Série A, 4 da B, 4 da C e completa com D (total 16)
  const quotas: Array<{ div: 'A' | 'B' | 'C' | 'D'; count: number }> = [
    { div: 'A', count: 4 },
    { div: 'B', count: 4 },
    { div: 'C', count: 4 },
    { div: 'D', count: 4 },
  ];

  for (const q of quotas) {
    const pool = [...getClubsByDivision(q.div)].filter((c) => !pickedIds.has(c.id));
    // Embaralhamento Fisher-Yates determinístico
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    for (const c of pool) {
      if (participants.length >= 16) break;
      if (pickedIds.size >= 16) break;
      pickedIds.add(c.id);
      participants.push(c);
      if (participants.filter((p) => getClubDivision(p.id) === q.div).length >= q.count + 1) {
        break;
      }
    }
  }

  // Completa até 16 caso falte algum
  for (const c of ALL_CLUBS) {
    if (participants.length >= 16) break;
    if (!pickedIds.has(c.id)) {
      pickedIds.add(c.id);
      participants.push(c);
    }
  }

  // Embaralha os 15 adversários e coloca o clube do usuário no 1º confronto
  const others = participants.slice(1);
  for (let i = others.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [others[i], others[j]] = [others[j], others[i]];
  }
  const ordered = [participants[0], ...others];

  const matches: CupMatch[] = [];
  for (let i = 0; i < 8; i++) {
    const c1 = ordered[i * 2];
    const c2 = ordered[i * 2 + 1];
    const flip = rng() > 0.5;
    matches.push({
      id: `cup-${seasonYear}-r16-${i + 1}`,
      stage: 'round_of_16',
      homeClubId: flip ? c2.id : c1.id,
      awayClubId: flip ? c1.id : c2.id,
      played: false,
      homeGoals: 0,
      awayGoals: 0,
      winnerClubId: null,
    });
  }

  return {
    seasonYear,
    currentStage: 'round_of_16',
    matches,
    userEliminated: false,
    championClubId: null,
    finished: false,
    userMatches: 0,
    userGoals: 0,
    userAssists: 0,
  };
}

export function getUserPendingCupMatch(
  cup: NationalCupState,
  userClubId: string,
  leagueRound: number,
  leagueFinished: boolean,
): CupMatch | null {
  if (cup.finished || cup.userEliminated) return null;
  const requiredRound = CUP_STAGE_UNLOCK_ROUND[cup.currentStage];
  if (!leagueFinished && leagueRound < requiredRound) return null;

  return (
    cup.matches.find(
      (m) =>
        m.stage === cup.currentStage &&
        !m.played &&
        (m.homeClubId === userClubId || m.awayClubId === userClubId),
    ) ?? null
  );
}

/**
 * Registra o resultado do jogo do usuário na Copa Nacional, simula os outros confrontos
 * da fase atual e gera automaticamente a fase seguinte (Quartas → Semi → Final).
 */
export function resolveCupStageWithUserResult(
  cup: NationalCupState,
  matchId: string,
  userClubId: string,
  input: {
    homeGoals: number;
    awayGoals: number;
    userGoals: number;
    userAssists: number;
  },
): {
  cup: NationalCupState;
  userWon: boolean;
  becameChampion: boolean;
  prizeMoney: number;
  penalties?: { home: number; away: number };
} {
  const rng = mulberry32(cup.seasonYear * 733 + cup.matches.length * 41);
  const stage = cup.currentStage;
  const stageMatches = cup.matches.filter((m) => m.stage === stage);

  let userWon = false;
  let userPenalties: { home: number; away: number } | undefined;

  const updatedMatches = cup.matches.map((m) => {
    if (m.stage !== stage || m.played) return m;

    if (m.id === matchId) {
      let winnerClubId: string;
      let penalties: { home: number; away: number } | undefined;
      if (input.homeGoals !== input.awayGoals) {
        winnerClubId =
          input.homeGoals > input.awayGoals ? m.homeClubId : m.awayClubId;
      } else {
        // Empate -> disputa de pênaltis determinística (pequena vantagem se o usuário marcou gol)
        let pHome = 4;
        let pAway = 3;
        const userIsHome = m.homeClubId === userClubId;
        const userWinsPen = rng() + (input.userGoals > 0 ? 0.14 : 0) >= 0.48;
        if (userIsHome) {
          pHome = userWinsPen ? 4 : 3;
          pAway = userWinsPen ? 3 : 4;
        } else {
          pAway = userWinsPen ? 4 : 3;
          pHome = userWinsPen ? 3 : 4;
        }
        penalties = { home: pHome, away: pAway };
        winnerClubId = pHome > pAway ? m.homeClubId : m.awayClubId;
      }
      userWon = winnerClubId === userClubId;
      userPenalties = penalties;
      return {
        ...m,
        played: true,
        homeGoals: input.homeGoals,
        awayGoals: input.awayGoals,
        penalties,
        winnerClubId,
      };
    }

    const h = getClubById(m.homeClubId, ALL_CLUBS) ?? ALL_CLUBS[0];
    const a = getClubById(m.awayClubId, ALL_CLUBS) ?? ALL_CLUBS[1];
    const sim = simulateCupScore(h, a, rng);
    return {
      ...m,
      played: true,
      homeGoals: sim.homeGoals,
      awayGoals: sim.awayGoals,
      penalties: sim.penalties,
      winnerClubId: sim.winnerClubId,
    };
  });

  const stageWinners = updatedMatches
    .filter((m) => m.stage === stage && m.winnerClubId)
    .map((m) => m.winnerClubId!);

  const stageIdx = CUP_STAGE_ORDER.indexOf(stage);
  const isFinal = stage === 'final' || stageMatches.length <= 1;

  let nextStage: CupStageId = stage;
  let nextMatches = updatedMatches;
  let finished = isFinal;
  let championClubId: string | null = isFinal ? stageWinners[0] ?? null : null;

  if (!isFinal && stageIdx + 1 < CUP_STAGE_ORDER.length) {
    nextStage = CUP_STAGE_ORDER[stageIdx + 1];
    const generated: CupMatch[] = [];
    for (let i = 0; i + 1 < stageWinners.length; i += 2) {
      generated.push({
        id: `cup-${cup.seasonYear}-${nextStage}-${i / 2 + 1}`,
        stage: nextStage,
        homeClubId: stageWinners[i],
        awayClubId: stageWinners[i + 1],
        played: false,
        homeGoals: 0,
        awayGoals: 0,
        winnerClubId: null,
      });
    }
    nextMatches = [...updatedMatches, ...generated];
  }

  const becameChampion = finished && championClubId === userClubId;
  const prizeMoney = userWon ? CUP_STAGE_PRIZE[stage] : Math.round(CUP_STAGE_PRIZE[stage] * 0.25);

  return {
    userWon,
    becameChampion,
    prizeMoney,
    penalties: userPenalties,
    cup: {
      ...cup,
      currentStage: nextStage,
      matches: nextMatches,
      userEliminated: cup.userEliminated || !userWon,
      championClubId,
      finished,
      userMatches: cup.userMatches + 1,
      userGoals: cup.userGoals + Math.max(0, input.userGoals),
      userAssists: cup.userAssists + Math.max(0, input.userAssists),
    },
  };
}

/**
 * Simula fases restantes da Copa Nacional quando o usuário já foi eliminado,
 * para que a Copa sempre termine coroando um campeão nacional no fim da temporada.
 */
export function advanceCupIfUserEliminated(
  cup: NationalCupState,
  leagueRound: number,
  leagueFinished: boolean,
): NationalCupState {
  if (cup.finished || !cup.userEliminated) return cup;

  let current = cup;
  const rng = mulberry32(cup.seasonYear * 997 + leagueRound * 37);

  while (!current.finished) {
    const requiredRound = CUP_STAGE_UNLOCK_ROUND[current.currentStage];
    if (!leagueFinished && leagueRound < requiredRound) break;

    const stage = current.currentStage;
    const updatedMatches = current.matches.map((m) => {
      if (m.stage !== stage || m.played) return m;
      const h = getClubById(m.homeClubId, ALL_CLUBS) ?? ALL_CLUBS[0];
      const a = getClubById(m.awayClubId, ALL_CLUBS) ?? ALL_CLUBS[1];
      const sim = simulateCupScore(h, a, rng);
      return {
        ...m,
        played: true,
        homeGoals: sim.homeGoals,
        awayGoals: sim.awayGoals,
        penalties: sim.penalties,
        winnerClubId: sim.winnerClubId,
      };
    });

    const winners = updatedMatches
      .filter((m) => m.stage === stage && m.winnerClubId)
      .map((m) => m.winnerClubId!);
    const stageIdx = CUP_STAGE_ORDER.indexOf(stage);
    if (stage === 'final' || winners.length <= 1) {
      current = {
        ...current,
        matches: updatedMatches,
        championClubId: winners[0] ?? null,
        finished: true,
      };
      break;
    }

    const nextStage = CUP_STAGE_ORDER[stageIdx + 1];
    const nextGen: CupMatch[] = [];
    for (let i = 0; i + 1 < winners.length; i += 2) {
      nextGen.push({
        id: `cup-${current.seasonYear}-${nextStage}-${i / 2 + 1}`,
        stage: nextStage,
        homeClubId: winners[i],
        awayClubId: winners[i + 1],
        played: false,
        homeGoals: 0,
        awayGoals: 0,
        winnerClubId: null,
      });
    }
    current = {
      ...current,
      currentStage: nextStage,
      matches: [...updatedMatches, ...nextGen],
    };
  }

  return current;
}

export function createInitialNationalTeamState(): NationalTeamState {
  return {
    caps: 0,
    goals: 0,
    assists: 0,
    wins: 0,
    lastCallUpRound: 0,
    pendingCallUp: null,
  };
}

/**
 * Avalia se o atleta cumpre os requisitos para convocação à Seleção Sub-20 ou Principal.
 */
export function evaluateNationalCallUpEligibility(params: {
  age: number;
  overall: number;
  fame: number;
  avgRating: number;
  division: 'D' | 'C' | 'B' | 'A';
}): NationalSquadLevel | null {
  const { age, overall, fame, avgRating, division } = params;

  if (
    overall >= 68 ||
    fame >= 55 ||
    (division === 'A' && avgRating >= 7.0)
  ) {
    return 'principal';
  }

  if (
    age <= 20 &&
    (overall >= 52 || (fame >= 22 && avgRating >= 6.8))
  ) {
    return 'sub20';
  }

  return null;
}

/**
 * Gera uma convocação oficial em Data FIFA (Rodadas 10 e 22) caso elegível.
 */
export function maybeGenerateNationalCallUp(params: {
  state: NationalTeamState;
  seasonYear: number;
  leagueRound: number;
  age: number;
  overall: number;
  fame: number;
  avgRating: number;
  division: 'D' | 'C' | 'B' | 'A';
  forceCheck?: boolean;
}): NationalTeamState {
  const {
    state,
    seasonYear,
    leagueRound,
    age,
    overall,
    fame,
    avgRating,
    division,
    forceCheck = false,
  } = params;

  if (state.pendingCallUp && !state.pendingCallUp.played) {
    return state;
  }

  const isFifaDate = forceCheck || FIFA_CALLUP_ROUNDS.includes(leagueRound);
  if (!isFifaDate || (!forceCheck && state.lastCallUpRound === leagueRound)) {
    return state;
  }

  const level = evaluateNationalCallUpEligibility({
    age,
    overall,
    fame,
    avgRating,
    division,
  });
  if (!level) return state;

  const idx = (seasonYear * 7 + leagueRound * 3 + state.caps) % INTERNATIONAL_OPPONENTS.length;
  const baseOpponent = INTERNATIONAL_OPPONENTS[idx];
  const opponent: NationalOpponent =
    level === 'sub20'
      ? {
          ...baseOpponent,
          name: `${baseOpponent.name} Sub-20`,
          overall: Math.max(54, baseOpponent.overall - 18),
        }
      : baseOpponent;

  const competitionLabel =
    level === 'sub20'
      ? leagueRound <= 15
        ? 'Amistoso Internacional Sub-20'
        : 'Torneio Sul-Americano Sub-20'
      : leagueRound <= 15
        ? 'Eliminatórias Sul-Americanas'
        : 'Clássico Internacional Data FIFA';

  return {
    ...state,
    lastCallUpRound: leagueRound,
    pendingCallUp: {
      id: `nat-${seasonYear}-r${leagueRound}-${level}`,
      seasonYear,
      roundTriggered: leagueRound,
      squadLevel: level,
      competitionLabel,
      opponent,
      played: false,
    },
  };
}
