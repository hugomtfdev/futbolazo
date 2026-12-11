import { describe, expect, it } from 'vitest';
import { SERIES_D_CLUBS } from '@/data/brazilianLeague';
import {
  completeCupMatch,
  completeNationalTeamMatch,
  createCareer,
  normalizeCareerState,
  type CareerState,
} from '@/simulation/career';
import {
  advanceCupIfUserEliminated,
  createNationalCup,
  CUP_STAGE_UNLOCK_ROUND,
  evaluateNationalCallUpEligibility,
  getUserPendingCupMatch,
  maybeGenerateNationalCallUp,
} from '@/simulation/cupAndNationalTeam';

function makeCareer(): CareerState {
  return createCareer({
    name: 'Pedro Henrique',
    position: 'ATA',
    clubId: SERIES_D_CLUBS[0].id,
    appearance: {
      skinTone: '#e0a679',
      skinShadow: '#b87d50',
      hairColor: '#1b1614',
      jerseyNumber: 9,
    },
    seed: 2026,
  });
}

describe('Sprint 5.3 — Copa Nacional & Convocação para a Seleção', () => {
  it('monta chave de 16 clubes únicos com o clube do usuário nas Oitavas de Final', () => {
    const cup = createNationalCup(2026, SERIES_D_CLUBS[0].id, 2026);
    expect(cup.currentStage).toBe('round_of_16');
    expect(cup.matches).toHaveLength(8);

    const clubIds = new Set<string>();
    for (const m of cup.matches) {
      clubIds.add(m.homeClubId);
      clubIds.add(m.awayClubId);
    }
    expect(clubIds.size).toBe(16);
    expect(clubIds.has(SERIES_D_CLUBS[0].id)).toBe(true);

    // Antes da Rodada 5, confronto ainda não está liberado
    expect(getUserPendingCupMatch(cup, SERIES_D_CLUBS[0].id, 4, false)).toBeNull();
    // Na Rodada 5, Oitavas liberam
    expect(getUserPendingCupMatch(cup, SERIES_D_CLUBS[0].id, 5, false)).not.toBeNull();
  });

  it('avança Oitavas → Quartas → Semifinal → Final e concede troféu ao campeão da Copa', () => {
    let career = makeCareer();
    const clubId = career.player.clubId;
    const stages = ['round_of_16', 'quarter_finals', 'semi_finals', 'final'] as const;

    for (const stage of stages) {
      const unlockRound = CUP_STAGE_UNLOCK_ROUND[stage];
      const match = getUserPendingCupMatch(career.cup, clubId, unlockRound, false);
      expect(match).not.toBeNull();
      const userIsHome = match!.homeClubId === clubId;

      const res = completeCupMatch(career, {
        fixtureId: match!.id,
        homeGoals: userIsHome ? 2 : 0,
        awayGoals: userIsHome ? 0 : 2,
        userGoals: 1,
        userAssists: 1,
        userRating: 8.1,
      });
      career = res.career;
    }

    expect(career.cup.finished).toBe(true);
    expect(career.cup.championClubId).toBe(clubId);
    expect(career.cup.userMatches).toBe(4);
    expect(career.cup.userGoals).toBe(4);
    expect(career.player.trophies).toContain('Campeão Copa Nacional (2026)');
  });

  it('simula o restante da Copa até a final quando o usuário é eliminado', () => {
    let career = makeCareer();
    const clubId = career.player.clubId;
    const r16 = getUserPendingCupMatch(career.cup, clubId, 5, false)!;
    const userIsHome = r16.homeClubId === clubId;

    // Usuário perde nas Oitavas
    const lost = completeCupMatch(career, {
      fixtureId: r16.id,
      homeGoals: userIsHome ? 0 : 3,
      awayGoals: userIsHome ? 3 : 0,
      userGoals: 0,
      userAssists: 0,
      userRating: 5.8,
    });
    career = lost.career;
    expect(career.cup.userEliminated).toBe(true);
    expect(getUserPendingCupMatch(career.cup, clubId, 12, false)).toBeNull();

    // Avança a Copa até o fim da temporada -> coroa outro campeão
    const finishedCup = advanceCupIfUserEliminated(career.cup, 30, true);
    expect(finishedCup.finished).toBe(true);
    expect(finishedCup.championClubId).not.toBeNull();
    expect(finishedCup.championClubId).not.toBe(clubId);
  });

  it('avalia elegibilidade Sub-20 e Principal, gera convocação na Data FIFA e conclui jogo pela Seleção', () => {
    expect(
      evaluateNationalCallUpEligibility({
        age: 16,
        overall: 48,
        fame: 12,
        avgRating: 6.2,
        division: 'D',
      }),
    ).toBeNull();

    expect(
      evaluateNationalCallUpEligibility({
        age: 18,
        overall: 54,
        fame: 20,
        avgRating: 6.5,
        division: 'D',
      }),
    ).toBe('sub20');

    expect(
      evaluateNationalCallUpEligibility({
        age: 22,
        overall: 70,
        fame: 45,
        avgRating: 7.1,
        division: 'B',
      }),
    ).toBe('principal');

    let career = makeCareer();
    const called = maybeGenerateNationalCallUp({
      state: career.nationalTeam,
      seasonYear: 2026,
      leagueRound: 10,
      age: 18,
      overall: 55,
      fame: 25,
      avgRating: 7.0,
      division: 'C',
    });
    expect(called.pendingCallUp).not.toBeNull();
    expect(called.pendingCallUp?.squadLevel).toBe('sub20');

    career = { ...career, nationalTeam: called };
    const moneyBefore = career.player.money;
    const fameBefore = career.player.fame;

    const played = completeNationalTeamMatch(career, {
      fixtureId: called.pendingCallUp!.id,
      homeGoals: 3,
      awayGoals: 1,
      userGoals: 2,
      userAssists: 1,
      userRating: 8.6,
    });
    expect(played.career.nationalTeam.caps).toBe(1);
    expect(played.career.nationalTeam.goals).toBe(2);
    expect(played.career.nationalTeam.assists).toBe(1);
    expect(played.career.nationalTeam.wins).toBe(1);
    expect(played.career.nationalTeam.pendingCallUp).toBeNull();
    expect(played.career.player.money).toBeGreaterThan(moneyBefore);
    expect(played.career.player.fame).toBeGreaterThan(fameBefore);
  });

  it('normaliza saves antigos sem cup/nationalTeam sem erro', () => {
    const career = makeCareer();
    const legacy = {
      ...career,
      cup: undefined,
      nationalTeam: undefined,
    } as unknown as CareerState;

    const normalized = normalizeCareerState(legacy);
    expect(normalized.cup.matches).toHaveLength(8);
    expect(normalized.nationalTeam.caps).toBe(0);
  });
});
