import {
  ALL_CLUBS,
  getClubById,
  getClubsByDivision,
  SERIES_D_CLUBS,
  type ClubDefinition,
  type LeagueDivision,
} from '@/data/brazilianLeague';
import { type TacticalStyle } from '@/engine/ai/aiPresets';

/**
 * Sprint 3.1 — Motor puro da Liga Brasileira Fictícia (zero DOM, zero Canvas).
 * Gerencia calendário turno e returno (30 rodadas), simulação automática das partidas
 * dos outros clubes, tabela de classificação (critérios brasileiros) e artilharia.
 */

export interface MatchGoalRecord {
  playerName: string;
  clubId: string;
  minute: number;
  isUser?: boolean;
}

export interface Fixture {
  id: string;
  round: number;
  homeClubId: string;
  awayClubId: string;
  played: boolean;
  homeGoals: number;
  awayGoals: number;
  goalScorers: MatchGoalRecord[];
}

export type FormResult = 'V' | 'E' | 'D';

export interface StandingRow {
  clubId: string;
  clubName: string;
  shortName: string;
  primaryColor: string;
  secondaryColor: string;
  played: number;
  wins: number;
  draws: number;
  losses: number;
  goalsFor: number;
  goalsAgainst: number;
  goalDiff: number;
  points: number;
  /** Últimos 5 resultados (do mais antigo ao mais recente) */
  form: FormResult[];
}

export interface TopScorerRow {
  playerName: string;
  clubId: string;
  clubShortName: string;
  goals: number;
  isUser: boolean;
}

export interface LeagueSeasonState {
  seasonYear: number;
  division: LeagueDivision;
  /** IDs dos 16 clubes participantes desta temporada (suporta acesso/rebaixamento dinâmico) */
  clubIds?: string[];
  currentRound: number;
  totalRounds: number;
  fixtures: Fixture[];
  finished: boolean;
}

export interface SeasonOutcome {
  rank: number;
  champion: boolean;
  promoted: boolean;
  relegated: boolean;
  nextDivision: LeagueDivision;
}

export function getNextDivisionUp(div: LeagueDivision): LeagueDivision | null {
  if (div === 'D') return 'C';
  if (div === 'C') return 'B';
  if (div === 'B') return 'A';
  return null;
}

export function getNextDivisionDown(div: LeagueDivision): LeagueDivision | null {
  if (div === 'A') return 'B';
  if (div === 'B') return 'C';
  if (div === 'C') return 'D';
  return null;
}

/** Resolve a lista de clubes participantes da temporada atual. */
export function getSeasonClubs(
  season: LeagueSeasonState,
  fallbackClubs?: readonly ClubDefinition[],
): ClubDefinition[] {
  if (season.clubIds && season.clubIds.length > 0) {
    const resolved = season.clubIds
      .map((id) => getClubById(id, ALL_CLUBS))
      .filter((c): c is ClubDefinition => Boolean(c));
    if (resolved.length === season.clubIds.length) {
      return resolved;
    }
  }
  return [...(fallbackClubs ?? getClubsByDivision(season.division))];
}

/** Monta a grade de 16 clubes da divisão-alvo garantindo a presença de `mustIncludeClubId`. */
export function buildDivisionRosterWithClub(
  targetDivision: LeagueDivision,
  mustIncludeClubId: string,
): ClubDefinition[] {
  const base = [...getClubsByDivision(targetDivision)];
  if (base.some((c) => c.id === mustIncludeClubId)) {
    return base;
  }
  const club = getClubById(mustIncludeClubId, ALL_CLUBS);
  if (!club) return base;
  return [club, ...base.slice(0, base.length - 1)];
}

/** PRNG Mulberry32 determinístico para calendário e simulação de rodadas. */
export function createSeededRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Gera calendário turno e returno pelo método do círculo (Berger):
 * - Para 16 clubes: 30 rodadas × 8 partidas = 240 jogos
 * - Cada clube joga exatamente 1 vez por rodada
 * - Cada par de clubes se enfrenta 1x em casa e 1x fora
 */
export function generateRoundRobinSchedule(
  clubIds: readonly string[],
  seed = 2026,
): Fixture[] {
  if (clubIds.length < 2 || clubIds.length % 2 !== 0) {
    throw new Error('A liga precisa de um número par de clubes (>= 2).');
  }

  // Embaralha a ordem inicial de forma determinística por seed
  const rng = createSeededRng(seed);
  const teams = [...clubIds];
  for (let i = teams.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [teams[i], teams[j]] = [teams[j], teams[i]];
  }

  const n = teams.length;
  const half = n / 2;
  const firstHalfRounds = n - 1;
  const firstHalf: Fixture[] = [];

  const rotating = teams.slice(1);
  const fixed = teams[0];

  for (let r = 0; r < firstHalfRounds; r++) {
    const roundNum = r + 1;
    const roundTeams = [fixed, ...rotating];

    for (let i = 0; i < half; i++) {
      const tA = roundTeams[i];
      const tB = roundTeams[n - 1 - i];

      // Alterna mando de campo para evitar sequências longas em casa/fora
      const flipHome = i === 0 ? r % 2 === 1 : (r + i) % 2 === 1;
      const homeClubId = flipHome ? tB : tA;
      const awayClubId = flipHome ? tA : tB;

      firstHalf.push({
        id: `r${roundNum}-m${i + 1}`,
        round: roundNum,
        homeClubId,
        awayClubId,
        played: false,
        homeGoals: 0,
        awayGoals: 0,
        goalScorers: [],
      });
    }

    // Rotaciona no sentido horário mantendo teams[0] fixo
    const last = rotating.pop()!;
    rotating.unshift(last);
  }

  // Returno: inverte todos os mandos de campo
  const secondHalf: Fixture[] = firstHalf.map((f, idx) => {
    const roundNum = f.round + firstHalfRounds;
    const matchNum = (idx % half) + 1;
    return {
      id: `r${roundNum}-m${matchNum}`,
      round: roundNum,
      homeClubId: f.awayClubId,
      awayClubId: f.homeClubId,
      played: false,
      homeGoals: 0,
      awayGoals: 0,
      goalScorers: [],
    };
  });

  return [...firstHalf, ...secondHalf];
}

export function createLeagueSeason(
  clubs: readonly ClubDefinition[] = SERIES_D_CLUBS,
  seasonYear = 2026,
  seed = 2026,
  division: LeagueDivision = 'D',
): LeagueSeasonState {
  const clubIds = clubs.map((c) => c.id);
  const fixtures = generateRoundRobinSchedule(clubIds, seed);
  const totalRounds = (clubs.length - 1) * 2;
  return {
    seasonYear,
    division,
    clubIds,
    currentRound: 1,
    totalRounds,
    fixtures,
    finished: false,
  };
}

function samplePoisson(lambda: number, rng: () => number): number {
  const clamped = Math.max(0.15, Math.min(4.2, lambda));
  const limit = Math.exp(-clamped);
  let p = 1;
  let k = 0;
  do {
    k++;
    p *= Math.max(1e-9, rng());
  } while (p > limit && k < 8);
  return k - 1;
}

function styleAttackBonus(style: TacticalStyle): number {
  switch (style) {
    case 'direct':
    case 'press':
      return 0.14;
    case 'counter':
      return 0.08;
    case 'possession':
      return 0.04;
    default:
      return 0;
  }
}

function pickScorer(club: ClubDefinition, rng: () => number): string {
  const roll = rng();
  if (roll < 0.5) return club.keyScorers[0];
  if (roll < 0.8) return club.keyScorers[1];
  return club.keyScorers[2];
}

/**
 * Simula uma partida entre dois clubes da IA gerando placar futebolístico realista
 * e lista de artilheiros (com minutos ordenados).
 */
export function simulateAiFixture(
  fixture: Fixture,
  clubsById: ReadonlyMap<string, ClubDefinition>,
  rng: () => number,
): Fixture {
  const home = clubsById.get(fixture.homeClubId);
  const away = clubsById.get(fixture.awayClubId);
  if (!home || !away) {
    throw new Error(`Clube não encontrado para partida ${fixture.id}.`);
  }

  const ovrDiff = home.overall - away.overall;
  // Média base ~2.45 gols/jogo com vantagem de mando (+0.28 gol esperado em casa)
  const homeLambda = Math.max(
    0.35,
    1.32 + ovrDiff * 0.045 + styleAttackBonus(home.tacticalStyle),
  );
  const awayLambda = Math.max(
    0.28,
    1.04 - ovrDiff * 0.045 + styleAttackBonus(away.tacticalStyle),
  );

  const homeGoals = samplePoisson(homeLambda, rng);
  const awayGoals = samplePoisson(awayLambda, rng);

  const goalScorers: MatchGoalRecord[] = [];
  for (let i = 0; i < homeGoals; i++) {
    goalScorers.push({
      playerName: pickScorer(home, rng),
      clubId: home.id,
      minute: 1 + Math.floor(rng() * 90),
    });
  }
  for (let i = 0; i < awayGoals; i++) {
    goalScorers.push({
      playerName: pickScorer(away, rng),
      clubId: away.id,
      minute: 1 + Math.floor(rng() * 90),
    });
  }
  goalScorers.sort((a, b) => a.minute - b.minute);

  return {
    ...fixture,
    played: true,
    homeGoals,
    awayGoals,
    goalScorers,
  };
}

/** Registra o resultado oficial de uma partida (ex.: partida jogada pelo usuário). */
export function recordMatchResult(
  season: LeagueSeasonState,
  fixtureId: string,
  result: {
    homeGoals: number;
    awayGoals: number;
    goalScorers?: MatchGoalRecord[];
  },
): LeagueSeasonState {
  let found = false;
  const fixtures = season.fixtures.map((f) => {
    if (f.id !== fixtureId) return f;
    found = true;
    return {
      ...f,
      played: true,
      homeGoals: Math.max(0, Math.floor(result.homeGoals)),
      awayGoals: Math.max(0, Math.floor(result.awayGoals)),
      goalScorers: [...(result.goalScorers ?? [])].sort(
        (a, b) => a.minute - b.minute,
      ),
    };
  });

  if (!found) {
    throw new Error(`Partida ${fixtureId} não encontrada no calendário.`);
  }

  return {
    ...season,
    fixtures,
  };
}

/**
 * Simula todas as partidas ainda não jogadas da rodada `round`.
 * Se todas as partidas da rodada atual forem concluídas, avança `currentRound`
 * (ou encerra a temporada se foi a última rodada).
 */
export function simulateRemainingRoundFixtures(
  season: LeagueSeasonState,
  round: number = season.currentRound,
  clubs?: readonly ClubDefinition[],
  seed?: number,
): LeagueSeasonState {
  const activeClubs = clubs ?? getSeasonClubs(season);
  const clubsById = new Map<string, ClubDefinition>(
    activeClubs.map((c) => [c.id, c]),
  );
  const rng = createSeededRng(seed ?? season.seasonYear * 1000 + round * 97);

  const fixtures = season.fixtures.map((f) => {
    if (f.round !== round || f.played) return f;
    return simulateAiFixture(f, clubsById, rng);
  });

  const roundComplete = fixtures
    .filter((f) => f.round === round)
    .every((f) => f.played);

  let currentRound = season.currentRound;
  let finished = season.finished;
  if (roundComplete && round === season.currentRound) {
    if (season.currentRound >= season.totalRounds) {
      finished = true;
    } else {
      currentRound = season.currentRound + 1;
    }
  }

  return {
    ...season,
    fixtures,
    currentRound,
    finished,
  };
}

export function getRoundFixtures(
  season: LeagueSeasonState,
  round: number = season.currentRound,
): Fixture[] {
  return season.fixtures.filter((f) => f.round === round);
}

export function getClubFixtureForRound(
  season: LeagueSeasonState,
  clubId: string,
  round: number = season.currentRound,
): Fixture | null {
  return (
    season.fixtures.find(
      (f) =>
        f.round === round &&
        (f.homeClubId === clubId || f.awayClubId === clubId),
    ) ?? null
  );
}

/**
 * Calcula a tabela de classificação completa pelos critérios oficiais brasileiros:
 * 1. Pontos -> 2. Vitórias -> 3. Saldo de Gols -> 4. Gols Pró -> 5. Nome do clube
 */
export function computeStandings(
  season: LeagueSeasonState,
  clubs?: readonly ClubDefinition[],
): StandingRow[] {
  const activeClubs = clubs ?? getSeasonClubs(season);
  const map = new Map<string, StandingRow>();
  for (const club of activeClubs) {
    map.set(club.id, {
      clubId: club.id,
      clubName: club.name,
      shortName: club.shortName,
      primaryColor: club.primaryColor,
      secondaryColor: club.secondaryColor,
      played: 0,
      wins: 0,
      draws: 0,
      losses: 0,
      goalsFor: 0,
      goalsAgainst: 0,
      goalDiff: 0,
      points: 0,
      form: [],
    });
  }

  const playedFixtures = season.fixtures
    .filter((f) => f.played)
    .sort((a, b) => a.round - b.round);

  for (const f of playedFixtures) {
    const home = map.get(f.homeClubId);
    const away = map.get(f.awayClubId);
    if (!home || !away) continue;

    home.played++;
    away.played++;
    home.goalsFor += f.homeGoals;
    home.goalsAgainst += f.awayGoals;
    away.goalsFor += f.awayGoals;
    away.goalsAgainst += f.homeGoals;

    if (f.homeGoals > f.awayGoals) {
      home.wins++;
      home.points += 3;
      away.losses++;
      home.form.push('V');
      away.form.push('D');
    } else if (f.homeGoals < f.awayGoals) {
      away.wins++;
      away.points += 3;
      home.losses++;
      home.form.push('D');
      away.form.push('V');
    } else {
      home.draws++;
      away.draws++;
      home.points += 1;
      away.points += 1;
      home.form.push('E');
      away.form.push('E');
    }
  }

  const rows = Array.from(map.values()).map((row) => ({
    ...row,
    goalDiff: row.goalsFor - row.goalsAgainst,
    form: row.form.slice(-5),
  }));

  rows.sort((a, b) => {
    if (b.points !== a.points) return b.points - a.points;
    if (b.wins !== a.wins) return b.wins - a.wins;
    if (b.goalDiff !== a.goalDiff) return b.goalDiff - a.goalDiff;
    if (b.goalsFor !== a.goalsFor) return b.goalsFor - a.goalsFor;
    return a.clubName.localeCompare(b.clubName, 'pt-BR');
  });

  return rows;
}

/** Ranking de artilheiros da competição a partir de todos os gols registrados. */
export function computeTopScorers(
  season: LeagueSeasonState,
  clubs?: readonly ClubDefinition[],
  limit = 15,
): TopScorerRow[] {
  const activeClubs = clubs ?? getSeasonClubs(season);
  const shortById = new Map(activeClubs.map((c) => [c.id, c.shortName]));
  const tally = new Map<string, TopScorerRow>();

  for (const f of season.fixtures) {
    if (!f.played) continue;
    for (const g of f.goalScorers) {
      const key = `${g.clubId}::${g.playerName}::${g.isUser ? 'u' : 'a'}`;
      const existing = tally.get(key);
      if (existing) {
        existing.goals++;
      } else {
        tally.set(key, {
          playerName: g.playerName,
          clubId: g.clubId,
          clubShortName: shortById.get(g.clubId) ?? '---',
          goals: 1,
          isUser: Boolean(g.isUser),
        });
      }
    }
  }

  return Array.from(tally.values())
    .sort((a, b) => {
      if (b.goals !== a.goals) return b.goals - a.goals;
      if (a.isUser !== b.isUser) return a.isUser ? -1 : 1;
      return a.playerName.localeCompare(b.playerName, 'pt-BR');
    })
    .slice(0, Math.max(1, limit));
}

/** Calcula o desfecho da temporada para um clube (Campeão, Acesso G4 ou Rebaixamento Z4). */
export function computeSeasonOutcome(
  season: LeagueSeasonState,
  clubId: string,
  clubs?: readonly ClubDefinition[],
): SeasonOutcome {
  const standings = computeStandings(season, clubs);
  const idx = standings.findIndex((r) => r.clubId === clubId);
  const rank = idx >= 0 ? idx + 1 : standings.length;
  const total = standings.length;

  const up = getNextDivisionUp(season.division);
  const down = getNextDivisionDown(season.division);
  const promoted = up !== null && rank <= 4;
  const relegated = down !== null && rank > total - 4;
  const champion = rank === 1;
  const nextDivision: LeagueDivision = promoted
    ? up!
    : relegated
      ? down!
      : season.division;

  return { rank, champion, promoted, relegated, nextDivision };
}
