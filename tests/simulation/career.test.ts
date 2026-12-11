import { describe, expect, it } from 'vitest';
import { SERIES_D_CLUBS } from '@/data/brazilianLeague';
import {
  buildInitialSkills,
  buyRecoverySession,
  completeCareerMatch,
  computeAverageRating,
  computeMarketValue,
  computeOverall,
  createCareer,
  HAIR_PRESETS,
  MAX_TRAININGS_PER_WEEK,
  SKIN_PRESETS,
  trainPlayerSkill,
} from '@/simulation/career';
import { computeTopScorers, getClubFixtureForRound } from '@/simulation/leagueEngine';

describe('Sprint 3.2/3.3 — Modelo Puro de Carreira, Treino & Fechamento de Rodada', () => {
  it('cria atleta de 16 anos com OVR inicial na faixa da Série D (45–50) e distribuição por posição', () => {
    const ata = buildInitialSkills('ATA');
    const zag = buildInitialSkills('ZAG');

    expect(computeOverall(ata)).toBeGreaterThanOrEqual(45);
    expect(computeOverall(ata)).toBeLessThanOrEqual(50);
    expect(ata.shooting).toBeGreaterThan(zag.shooting);
    expect(zag.tackling).toBeGreaterThan(ata.tackling);

    const career = createCareer({
      name: 'Gabriel Silva',
      position: 'ATA',
      clubId: SERIES_D_CLUBS[0].id,
      appearance: {
        skinTone: SKIN_PRESETS[1].skinTone,
        skinShadow: SKIN_PRESETS[1].skinShadow,
        hairColor: HAIR_PRESETS[0].color,
        jerseyNumber: 9,
      },
    });

    expect(career.player.age).toBe(16);
    expect(career.player.energy).toBe(100);
    expect(career.season.currentRound).toBe(1);
    expect(computeMarketValue(career.player)).toBeGreaterThan(25_000);
  });

  it('permite treinar atributos com limite semanal, custo de energia e recuperação paga', () => {
    let career = createCareer({
      name: 'Lucas Meia',
      position: 'MEI',
      clubId: SERIES_D_CLUBS[2].id,
      appearance: {
        skinTone: SKIN_PRESETS[0].skinTone,
        skinShadow: SKIN_PRESETS[0].skinShadow,
        hairColor: HAIR_PRESETS[1].color,
        jerseyNumber: 10,
      },
    });

    const initialPass = career.player.skills.passing;
    const t1 = trainPlayerSkill(career, 'passing');
    expect(t1.trained).toBe(true);
    expect(t1.gain).toBeGreaterThan(0);
    expect(t1.career.player.skills.passing).toBe(initialPass + t1.gain);
    expect(t1.career.player.energy).toBeLessThan(100);
    career = t1.career;

    const t2 = trainPlayerSkill(career, 'shooting');
    expect(t2.trained).toBe(true);
    career = t2.career;

    // 3º treino na mesma semana deve ser bloqueado
    const t3 = trainPlayerSkill(career, 'pace');
    expect(t3.trained).toBe(false);
    expect(career.trainedThisWeek).toBe(MAX_TRAININGS_PER_WEEK);

    const moneyBefore = career.player.money;
    const energyBefore = career.player.energy;
    const rec = buyRecoverySession(career);
    expect(rec.ok).toBe(true);
    expect(rec.career.player.energy).toBeGreaterThan(energyBefore);
    expect(rec.career.player.money).toBeLessThan(moneyBefore);
  });

  it('fecha a rodada pós-partida simulando os outros 7 jogos, pagando salário/bônus e registrando artilharia', () => {
    const career = createCareer({
      name: 'Matheus Gol',
      position: 'ATA',
      clubId: SERIES_D_CLUBS[0].id,
      appearance: {
        skinTone: SKIN_PRESETS[2].skinTone,
        skinShadow: SKIN_PRESETS[2].skinShadow,
        hairColor: HAIR_PRESETS[0].color,
        jerseyNumber: 9,
      },
    });

    const fixture = getClubFixtureForRound(career.season, career.player.clubId, 1)!;
    const userIsHome = fixture.homeClubId === career.player.clubId;

    const after = completeCareerMatch(career, {
      fixtureId: fixture.id,
      homeGoals: userIsHome ? 2 : 0,
      awayGoals: userIsHome ? 0 : 2,
      userGoals: 2,
      userAssists: 0,
      userRating: 8.6,
    });

    expect(after.week).toBe(2);
    expect(after.season.currentRound).toBe(2);
    expect(after.trainedThisWeek).toBe(0);
    expect(after.player.seasonStats.matchesPlayed).toBe(1);
    expect(after.player.seasonStats.goals).toBe(2);
    expect(after.player.seasonStats.wins).toBe(1);
    expect(computeAverageRating(after.player.seasonStats)).toBe(8.6);
    expect(after.player.money).toBeGreaterThan(career.player.money + career.player.weeklyWage);
    expect(after.lastMatchSummary?.outcome).toBe('V');

    const topScorers = computeTopScorers(after.season, SERIES_D_CLUBS, 10);
    expect(topScorers.some((s) => s.playerName === 'Matheus Gol' && s.isUser && s.goals === 2)).toBe(true);
  });
});
