import { describe, expect, it } from 'vitest';
import { SERIES_D_CLUBS } from '@/data/brazilianLeague';
import {
  acceptTransferOffer,
  completeCareerMatch,
  counterTransferOffer,
  createCareer,
  hireAgent,
  normalizeCareerState,
  rejectTransferOffer,
  requestMarketOffers,
  type CareerState,
} from '@/simulation/career';
import {
  computeNetSigningBonus,
  evaluateCounterOffer,
  generateTransferOffers,
} from '@/simulation/transfers';

function makeTestCareer(): CareerState {
  return createCareer({
    name: 'Lucas Silva',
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

describe('Sprint 5.2 — Mercado de Transferências, Agentes & Negociação de Contratos', () => {
  it('contrata empresário respeitando requisitos de OVR/Fama e saldo', () => {
    const career = makeTestCareer();
    expect(career.player.agentId).toBe('none');

    // Elite exige OVR 68+ ou Fama 52+ -> bloqueado para recém-criado
    const failElite = hireAgent(career, 'elite');
    expect(failElite.ok).toBe(false);

    // Regional custa R$ 800 (saldo inicial R$ 1.500) -> aprovado
    const okLocal = hireAgent(career, 'local');
    expect(okLocal.ok).toBe(true);
    expect(okLocal.career.player.agentId).toBe('local');
    expect(okLocal.career.player.money).toBe(700);

    // Tentar contratar o mesmo novamente falha
    const dup = hireAgent(okLocal.career, 'local');
    expect(dup.ok).toBe(false);
  });

  it('gera propostas determinísticas e oferece renovação no fim de temporada com bônus do agente', () => {
    const base = makeTestCareer();
    const withElite: CareerState = {
      ...base,
      player: {
        ...base.player,
        fame: 65,
        agentId: 'elite',
        skills: {
          pace: 74,
          curve: 70,
          tackling: 45,
          dribbling: 73,
          passing: 68,
          shooting: 76,
          heading: 66,
        },
      },
    };

    const offersNoAgent = generateTransferOffers({
      player: base.player,
      currentDivision: 'D',
      agentId: 'none',
      week: 31,
      seasonYear: 2026,
      seasonFinished: true,
    });
    const offersElite = generateTransferOffers({
      player: withElite.player,
      currentDivision: 'D',
      agentId: 'elite',
      week: 31,
      seasonYear: 2026,
      seasonFinished: true,
    });

    // Ambas trazem renovação no fim da temporada + propostas de outros clubes
    expect(offersNoAgent.some((o) => o.isRenewal)).toBe(true);
    expect(offersNoAgent.length).toBeGreaterThanOrEqual(3);
    expect(offersElite.length).toBeGreaterThan(offersNoAgent.length);
    // Agente elite garante mais paciência na negociação
    expect(offersElite[0].maxPatience).toBeGreaterThan(offersNoAgent[0].maxPatience);
  });

  it('avalia contrapropostas aceitando dentro do teto, contra-ofertando moderado e retirando abusivo', () => {
    const career = makeTestCareer();
    const scoutRes = requestMarketOffers(career);
    expect(scoutRes.ok).toBe(true);
    expect(scoutRes.count).toBeGreaterThanOrEqual(2);

    const offer = scoutRes.career.transferOffers[0];

    // 1. Dentro do teto -> clube aceita os termos
    const accepted = evaluateCounterOffer(offer, {
      wage: Math.min(offer.maxWage, offer.offeredWage + 50),
      goalBonus: offer.offeredGoalBonus,
      signingBonus: offer.offeredSigningBonus,
      contractSeasons: 3,
    });
    expect(accepted.outcome).toBe('accepted_terms');
    expect(accepted.offer.contractSeasons).toBe(3);

    // 2. Moderadamente acima (~12%) -> contraproposta intermediária e -1 paciência
    const countered = evaluateCounterOffer(offer, {
      wage: Math.round(offer.maxWage * 1.12),
      goalBonus: offer.maxGoalBonus,
      signingBonus: offer.maxSigningBonus,
      contractSeasons: 2,
    });
    expect(countered.outcome).toBe('countered');
    expect(countered.offer.patience).toBe(offer.patience - 1);
    expect(countered.offer.offeredWage).toBeGreaterThanOrEqual(offer.offeredWage);

    // 3. Abusivo (> 30% acima) -> diretoria encerra negociação
    const withdrawn = evaluateCounterOffer(offer, {
      wage: Math.round(offer.maxWage * 1.6),
      goalBonus: Math.round(offer.maxGoalBonus * 1.8),
      signingBonus: Math.round(offer.maxSigningBonus * 2),
      contractSeasons: 2,
    });
    expect(withdrawn.outcome).toBe('withdrawn');
    expect(withdrawn.offer.status).toBe('withdrawn');
    expect(withdrawn.offer.patience).toBe(0);
  });

  it('executa renovação e transferência com luvas líquidas (descontando comissão do agente) e recusa', () => {
    let career = makeTestCareer();
    career = hireAgent(career, 'local').career; // 5% comissão
    const scout = requestMarketOffers(career);
    career = scout.career;

    const firstOffer = career.transferOffers[0];
    const moneyBefore = career.player.money;
    const { net: expectedNet, commission } = computeNetSigningBonus(
      firstOffer.offeredSigningBonus,
      'local',
    );
    expect(commission).toBeGreaterThan(0);

    // Testa contraproposta via função de carreira
    const counterRes = counterTransferOffer(career, firstOffer.id, {
      wage: firstOffer.offeredWage,
      goalBonus: firstOffer.offeredGoalBonus,
      signingBonus: firstOffer.offeredSigningBonus,
      contractSeasons: 3,
    });
    expect(counterRes.ok).toBe(true);
    career = counterRes.career;

    // Recusar uma segunda proposta
    if (career.transferOffers.length > 1) {
      const secondId = career.transferOffers[1].id;
      career = rejectTransferOffer(career, secondId);
      expect(career.transferOffers.find((o) => o.id === secondId)?.status).toBe('rejected');
    }

    // Aceitar a primeira proposta (transferência imediata)
    const acceptRes = acceptTransferOffer(career, firstOffer.id);
    expect(acceptRes.ok).toBe(true);
    expect(acceptRes.career.player.clubId).toBe(firstOffer.clubId);
    expect(acceptRes.career.player.weeklyWage).toBe(firstOffer.offeredWage);
    expect(acceptRes.career.player.contract.seasonsRemaining).toBe(3);
    expect(acceptRes.career.player.money).toBe(moneyBefore + expectedNet);
  });

  it('soma bônus por gol do contrato no fechamento da rodada e normaliza saves antigos sem erro', () => {
    const career = makeTestCareer();
    career.player.contract.goalBonus = 150;
    const fixture = career.season.fixtures.find(
      (f) =>
        f.round === 1 &&
        (f.homeClubId === career.player.clubId || f.awayClubId === career.player.clubId),
    )!;
    const userIsHome = fixture.homeClubId === career.player.clubId;
    const after = completeCareerMatch(career, {
      fixtureId: fixture.id,
      homeGoals: userIsHome ? 2 : 0,
      awayGoals: userIsHome ? 0 : 2,
      userGoals: 2,
      userAssists: 0,
      userRating: 8.2,
    });

    // 2 gols * (200 base + 150 contrato) + 250 vitória + 150 nota >= 7.5 = 1100
    expect(after.lastMatchSummary?.bonusEarned).toBe(1100);

    // Simula save antigo sem agentId/contract/transferOffers
    const legacyRaw = {
      ...career,
      transferOffers: undefined,
      marketScoutUsedWeek: undefined,
      player: {
        ...career.player,
        agentId: undefined,
        contract: undefined,
      },
    } as unknown as CareerState;
    const migrated = normalizeCareerState(legacyRaw);
    expect(migrated.player.agentId).toBe('none');
    expect(migrated.player.contract.seasonsRemaining).toBe(2);
    expect(migrated.transferOffers).toEqual([]);
  });
});
