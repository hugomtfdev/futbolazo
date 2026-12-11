import { describe, expect, it } from 'vitest';
import {
  getClubById,
  SERIES_D_CLUBS,
  SERIES_D_PREVIEW_CLUBS,
} from '@/data/brazilianLeague';
import {
  computeStandings,
  computeTopScorers,
  createLeagueSeason,
  generateRoundRobinSchedule,
  getClubFixtureForRound,
  getRoundFixtures,
  recordMatchResult,
  simulateRemainingRoundFixtures,
} from '@/simulation/leagueEngine';

describe('Sprint 3.1 — Banco de 16 Clubes (Série D) & Motor Puro da Liga', () => {
  it('possui 16 clubes fictícios válidos com IDs/siglas únicas, OVR na faixa Série D e 3 artilheiros', () => {
    expect(SERIES_D_CLUBS).toHaveLength(16);
    expect(SERIES_D_PREVIEW_CLUBS).toHaveLength(4);

    const ids = new Set(SERIES_D_CLUBS.map((c) => c.id));
    const shorts = new Set(SERIES_D_CLUBS.map((c) => c.shortName));
    expect(ids.size).toBe(16);
    expect(shorts.size).toBe(16);

    for (const club of SERIES_D_CLUBS) {
      expect(club.overall).toBeGreaterThanOrEqual(45);
      expect(club.overall).toBeLessThanOrEqual(58);
      expect(club.keyScorers).toHaveLength(3);
      expect(getClubById(club.id)?.name).toBe(club.name);
    }
  });

  it('gera calendário turno e returno balanceado (30 rodadas, 240 jogos, 1x casa e 1x fora por par)', () => {
    const clubIds = SERIES_D_CLUBS.map((c) => c.id);
    const fixturesA = generateRoundRobinSchedule(clubIds, 2026);
    const fixturesB = generateRoundRobinSchedule(clubIds, 2026);

    expect(fixturesA).toEqual(fixturesB);
    expect(fixturesA).toHaveLength(240);

    // Cada rodada tem 8 jogos e todos os 16 clubes aparecem exatamente 1 vez
    for (let r = 1; r <= 30; r++) {
      const roundMatches = fixturesA.filter((f) => f.round === r);
      expect(roundMatches).toHaveLength(8);
      const seen = new Set<string>();
      for (const m of roundMatches) {
        expect(m.homeClubId).not.toBe(m.awayClubId);
        seen.add(m.homeClubId);
        seen.add(m.awayClubId);
      }
      expect(seen.size).toBe(16);
    }

    // Cada par ordenado (A em casa vs B fora) ocorre exatamente 1 vez na temporada
    const pairSet = new Set(fixturesA.map((f) => `${f.homeClubId}__${f.awayClubId}`));
    expect(pairSet.size).toBe(16 * 15);
  });

  it('simula uma temporada completa de 30 rodadas preservando invariantes da tabela e artilharia', () => {
    let season = createLeagueSeason(SERIES_D_CLUBS, 2026, 77);
    expect(season.currentRound).toBe(1);
    expect(season.totalRounds).toBe(30);
    expect(season.finished).toBe(false);

    for (let r = 1; r <= 30; r++) {
      season = simulateRemainingRoundFixtures(season, r, SERIES_D_CLUBS);
    }

    expect(season.finished).toBe(true);
    expect(season.currentRound).toBe(30);

    const standings = computeStandings(season, SERIES_D_CLUBS);
    expect(standings).toHaveLength(16);

    let totalWins = 0;
    let totalLosses = 0;
    let totalGF = 0;
    let totalGA = 0;
    for (const row of standings) {
      expect(row.played).toBe(30);
      expect(row.wins + row.draws + row.losses).toBe(30);
      expect(row.points).toBe(row.wins * 3 + row.draws);
      expect(row.goalDiff).toBe(row.goalsFor - row.goalsAgainst);
      expect(row.form).toHaveLength(5);
      totalWins += row.wins;
      totalLosses += row.losses;
      totalGF += row.goalsFor;
      totalGA += row.goalsAgainst;
    }

    expect(totalWins).toBe(totalLosses);
    expect(totalGF).toBe(totalGA);

    const avgGoalsPerMatch = totalGF / 240;
    expect(avgGoalsPerMatch).toBeGreaterThan(1.6);
    expect(avgGoalsPerMatch).toBeLessThan(3.8);

    const topScorers = computeTopScorers(season, SERIES_D_CLUBS, 10);
    expect(topScorers.length).toBeGreaterThan(0);
    expect(topScorers[0].goals).toBeGreaterThanOrEqual(topScorers[topScorers.length - 1].goals);
  });

  it('aplica critérios brasileiros de desempate (Pontos -> Vitórias -> Saldo -> Gols Pró)', () => {
    const clubs = SERIES_D_CLUBS.slice(0, 4);
    const season = {
      seasonYear: 2026,
      division: 'D' as const,
      currentRound: 3,
      totalRounds: 6,
      finished: false,
      fixtures: [
        // Clube 0: 1V 0E 1D = 3 pts, 1V, SG +1, GP 3
        // Clube 1: 0V 3E 0D = 3 pts, 0V, SG 0, GP 3 (perde no critério Vitórias!)
        // Clube 2: 1V 0E 1D = 3 pts, 1V, SG +1, GP 4 (vence Clube 0 em Gols Pró!)
        { id: 'f1', round: 1, homeClubId: clubs[0].id, awayClubId: clubs[3].id, played: true, homeGoals: 3, awayGoals: 1, goalScorers: [] },
        { id: 'f2', round: 2, homeClubId: clubs[3].id, awayClubId: clubs[0].id, played: true, homeGoals: 1, awayGoals: 0, goalScorers: [] },
        { id: 'f3', round: 1, homeClubId: clubs[2].id, awayClubId: clubs[3].id, played: true, homeGoals: 4, awayGoals: 2, goalScorers: [] },
        { id: 'f4', round: 2, homeClubId: clubs[3].id, awayClubId: clubs[2].id, played: true, homeGoals: 1, awayGoals: 0, goalScorers: [] },
        { id: 'f5', round: 1, homeClubId: clubs[1].id, awayClubId: clubs[3].id, played: true, homeGoals: 1, awayGoals: 1, goalScorers: [] },
        { id: 'f6', round: 2, homeClubId: clubs[1].id, awayClubId: clubs[3].id, played: true, homeGoals: 1, awayGoals: 1, goalScorers: [] },
        { id: 'f7', round: 3, homeClubId: clubs[1].id, awayClubId: clubs[3].id, played: true, homeGoals: 1, awayGoals: 1, goalScorers: [] },
      ],
    };

    const standings = computeStandings(season, clubs);
    const order = standings.filter((r) => r.clubId !== clubs[3].id).map((r) => r.clubId);
    // Todos os 3 têm 3 pontos: Clube 2 (1V, SG +1, GP 4) > Clube 0 (1V, SG +1, GP 3) > Clube 1 (0V)
    expect(order).toEqual([clubs[2].id, clubs[0].id, clubs[1].id]);
  });

  it('registra partida do usuário sem sobrescrevê-la ao simular os outros 7 jogos da rodada', () => {
    let season = createLeagueSeason(SERIES_D_CLUBS, 2026, 99);
    const userClubId = SERIES_D_CLUBS[0].id;
    const userFixture = getClubFixtureForRound(season, userClubId, 1)!;
    expect(userFixture).not.toBeNull();

    const userIsHome = userFixture.homeClubId === userClubId;
    season = recordMatchResult(season, userFixture.id, {
      homeGoals: userIsHome ? 3 : 0,
      awayGoals: userIsHome ? 0 : 3,
      goalScorers: [
        { playerName: 'Craque Usuário', clubId: userClubId, minute: 18, isUser: true },
        { playerName: 'Craque Usuário', clubId: userClubId, minute: 54, isUser: true },
        { playerName: 'Craque Usuário', clubId: userClubId, minute: 81, isUser: true },
      ],
    });

    season = simulateRemainingRoundFixtures(season, 1, SERIES_D_CLUBS);
    expect(season.currentRound).toBe(2);

    const r1 = getRoundFixtures(season, 1);
    expect(r1.every((f) => f.played)).toBe(true);

    const savedUserMatch = r1.find((f) => f.id === userFixture.id)!;
    expect(userIsHome ? savedUserMatch.homeGoals : savedUserMatch.awayGoals).toBe(3);

    const topScorers = computeTopScorers(season, SERIES_D_CLUBS, 5);
    expect(topScorers[0].playerName).toBe('Craque Usuário');
    expect(topScorers[0].goals).toBe(3);
    expect(topScorers[0].isUser).toBe(true);
  });
});
