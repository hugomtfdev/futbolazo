import { describe, expect, it } from 'vitest';
import {
  ALL_CLUBS,
  DIVISION_META,
  getClubById,
  getClubDivision,
  getClubsByDivision,
  SERIES_A_CLUBS,
  SERIES_B_CLUBS,
  SERIES_C_CLUBS,
  SERIES_D_CLUBS,
} from '@/data/brazilianLeague';
import {
  createCareer,
  HAIR_PRESETS,
  SKIN_PRESETS,
  startNextSeason,
} from '@/simulation/career';
import {
  buildDivisionRosterWithClub,
  computeSeasonOutcome,
  createLeagueSeason,
  getNextDivisionDown,
  getNextDivisionUp,
  getSeasonClubs,
  recordMatchResult,
  simulateRemainingRoundFixtures,
} from '@/simulation/leagueEngine';

describe('Sprint 5.1 — Pirâmide Completa (Série D → C → B → A) & Transição de Temporada', () => {
  it('possui 64 clubes fictícios únicos (16 por divisão) com faixas de OVR crescentes', () => {
    expect(ALL_CLUBS).toHaveLength(64);
    expect(SERIES_D_CLUBS).toHaveLength(16);
    expect(SERIES_C_CLUBS).toHaveLength(16);
    expect(SERIES_B_CLUBS).toHaveLength(16);
    expect(SERIES_A_CLUBS).toHaveLength(16);

    const ids = new Set(ALL_CLUBS.map((c) => c.id));
    const shorts = new Set(ALL_CLUBS.map((c) => c.shortName));
    expect(ids.size).toBe(64);
    expect(shorts.size).toBe(64);

    for (const c of SERIES_D_CLUBS) expect(c.overall).toBeLessThanOrEqual(57);
    for (const c of SERIES_C_CLUBS) {
      expect(c.overall).toBeGreaterThanOrEqual(58);
      expect(c.overall).toBeLessThanOrEqual(67);
    }
    for (const c of SERIES_B_CLUBS) {
      expect(c.overall).toBeGreaterThanOrEqual(68);
      expect(c.overall).toBeLessThanOrEqual(77);
    }
    for (const c of SERIES_A_CLUBS) {
      expect(c.overall).toBeGreaterThanOrEqual(78);
      expect(c.overall).toBeLessThanOrEqual(90);
    }

    expect(getClubDivision(SERIES_A_CLUBS[0].id)).toBe('A');
    expect(getClubById(SERIES_B_CLUBS[0].id)?.name).toBe(SERIES_B_CLUBS[0].name);
    expect(getClubsByDivision('C')).toHaveLength(16);
  });

  it('promove campeão da Série D para a Série C com troféu, +1 ano de idade e salário reajustado', () => {
    const career = createCareer({
      name: 'Vini Subida',
      position: 'ATA',
      clubId: SERIES_D_CLUBS[0].id,
      appearance: {
        skinTone: SKIN_PRESETS[1].skinTone,
        skinShadow: SKIN_PRESETS[1].skinShadow,
        hairColor: HAIR_PRESETS[0].color,
        jerseyNumber: 9,
      },
      seed: 101,
    });

    // Força vitória de 3x0 em todas as 30 partidas do clube do usuário para garantir título
    let season = career.season;
    for (let r = 1; r <= 30; r++) {
      const f = season.fixtures.find(
        (m) =>
          m.round === r &&
          (m.homeClubId === career.player.clubId ||
            m.awayClubId === career.player.clubId),
      )!;
      const isHome = f.homeClubId === career.player.clubId;
      season = recordMatchResult(season, f.id, {
        homeGoals: isHome ? 3 : 0,
        awayGoals: isHome ? 0 : 3,
      });
      season = simulateRemainingRoundFixtures(season, r);
    }

    expect(season.finished).toBe(true);
    const outcome = computeSeasonOutcome(season, career.player.clubId);
    expect(outcome.champion).toBe(true);
    expect(outcome.promoted).toBe(true);
    expect(outcome.nextDivision).toBe('C');

    const nextCareer = startNextSeason({ ...career, season });
    expect(nextCareer.season.division).toBe('C');
    expect(nextCareer.season.seasonYear).toBe(2027);
    expect(nextCareer.season.currentRound).toBe(1);
    expect(nextCareer.season.finished).toBe(false);
    expect(nextCareer.player.age).toBe(17);
    expect(nextCareer.player.weeklyWage).toBeGreaterThanOrEqual(
      DIVISION_META.C.baseWeeklyWage,
    );
    expect(nextCareer.player.trophies).toContain('Campeão Série D (2026)');
    expect(nextCareer.player.careerHistory).toHaveLength(1);
    expect(getSeasonClubs(nextCareer.season)).toHaveLength(16);
    expect(
      getSeasonClubs(nextCareer.season).some(
        (c) => c.id === career.player.clubId,
      ),
    ).toBe(true);
  });

  it('aplica rebaixamento Z4 na Série B para a Série C e respeita limites da pirâmide', () => {
    expect(getNextDivisionUp('A')).toBeNull();
    expect(getNextDivisionDown('D')).toBeNull();
    expect(getNextDivisionDown('B')).toBe('C');

    const rosterB = buildDivisionRosterWithClub('B', SERIES_B_CLUBS[0].id);
    let seasonB = createLeagueSeason(rosterB, 2027, 55, 'B');
    const clubId = SERIES_B_CLUBS[0].id;

    // Força 30 derrotas por 0x3 para garantir Z4
    for (let r = 1; r <= 30; r++) {
      const f = seasonB.fixtures.find(
        (m) => m.round === r && (m.homeClubId === clubId || m.awayClubId === clubId),
      )!;
      const isHome = f.homeClubId === clubId;
      seasonB = recordMatchResult(seasonB, f.id, {
        homeGoals: isHome ? 0 : 3,
        awayGoals: isHome ? 3 : 0,
      });
      seasonB = simulateRemainingRoundFixtures(seasonB, r, rosterB);
    }

    const outcome = computeSeasonOutcome(seasonB, clubId, rosterB);
    expect(outcome.relegated).toBe(true);
    expect(outcome.promoted).toBe(false);
    expect(outcome.nextDivision).toBe('C');
  });
});
