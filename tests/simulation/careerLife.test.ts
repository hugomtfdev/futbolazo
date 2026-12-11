import { describe, expect, it } from 'vitest';
import { SERIES_D_CLUBS } from '@/data/brazilianLeague';
import {
  completeCareerMatch,
  createCareer,
  equipBootsItem,
  getEffectiveMatchSkills,
  HAIR_PRESETS,
  interactWithRelationship,
  MAX_SOCIAL_ACTIONS_PER_WEEK,
  normalizeCareerState,
  purchaseStoreItem,
  resolveWeeklyDilemma,
  SKIN_PRESETS,
} from '@/simulation/career';
import {
  computeSponsorMatchBonus,
  computeTeammatePassBonus,
  getSquadStatus,
  STORE_ITEMS,
} from '@/simulation/careerLife';
import {
  DILEMMA_CATALOG,
  getDilemmaById,
  pickWeeklyDilemma,
} from '@/simulation/dilemmas';
import { generatePostRoundNewspaper } from '@/simulation/newspaper';
import {
  parseCareerFromJson,
  serializeCareerToJson,
  summarizeSaveSlot,
} from '@/simulation/saveSystem';
import { getClubFixtureForRound } from '@/simulation/leagueEngine';

function makeTestCareer() {
  return createCareer({
    name: 'Cauã Promessa',
    position: 'ATA',
    clubId: SERIES_D_CLUBS[0].id,
    appearance: {
      skinTone: SKIN_PRESETS[1].skinTone,
      skinShadow: SKIN_PRESETS[1].skinShadow,
      hairColor: HAIR_PRESETS[0].color,
      jerseyNumber: 9,
    },
  });
}

describe('Sprint 4.1 — 5 Relacionamentos & Loja de Estilo de Vida/Equipamentos', () => {
  it('inicializa os 5 relacionamentos, calcula status no elenco, bônus de passe e patrocínio', () => {
    const career = makeTestCareer();
    expect(career.player.relationships).toEqual({
      coach: 55,
      teammates: 58,
      fans: 45,
      partner: 60,
      sponsor: 35,
    });

    expect(getSquadStatus(30)).toBe('Reserva');
    expect(getSquadStatus(55)).toBe('Titular');
    expect(getSquadStatus(82)).toBe('Capitão');

    expect(computeTeammatePassBonus(90)).toBeGreaterThan(
      computeTeammatePassBonus(20) + 0.2,
    );
    expect(computeSponsorMatchBonus(20)).toBe(0);
    expect(computeSponsorMatchBonus(60)).toBeGreaterThan(150);
  });

  it('permite interações sociais semanais respeitando limite, saldo e energia', () => {
    let career = makeTestCareer();
    const first = interactWithRelationship(career, 'teammates');
    expect(first.ok).toBe(true);
    expect(first.career.player.relationships.teammates).toBeGreaterThan(
      career.player.relationships.teammates,
    );
    expect(first.career.player.money).toBeLessThan(career.player.money);
    career = first.career;

    const second = interactWithRelationship(career, 'coach');
    expect(second.ok).toBe(true);
    career = second.career;

    // 3ª interação na mesma semana deve ser bloqueada
    const third = interactWithRelationship(career, 'fans');
    expect(third.ok).toBe(false);
    expect(career.socialActionsThisWeek).toBe(MAX_SOCIAL_ACTIONS_PER_WEEK);
  });

  it('compra e equipa chuteiras aplicando bônus efetivo nos atributos em campo e compra estilo de vida/energia', () => {
    let career = makeTestCareer();
    career = {
      ...career,
      player: { ...career.player, money: 10_000, energy: 50 },
    };

    const boots = STORE_ITEMS.find((i) => i.id === 'boots-ouro')!;
    const buyBoots = purchaseStoreItem(career, boots.id);
    expect(buyBoots.ok).toBe(true);
    expect(buyBoots.career.player.equippedBootsId).toBe(boots.id);
    expect(buyBoots.career.player.inventory).toContain(boots.id);

    const effective = getEffectiveMatchSkills(buyBoots.career.player);
    expect(effective.shooting).toBe(buyBoots.career.player.skills.shooting + 4);
    expect(effective.curve).toBe(buyBoots.career.player.skills.curve + 4);
    expect(effective.dribbling).toBe(buyBoots.career.player.skills.dribbling + 3);

    // Compra 2ª chuteira e alterna equipar
    const boots2 = purchaseStoreItem(buyBoots.career, 'boots-varzea');
    expect(boots2.ok).toBe(true);
    expect(boots2.career.player.equippedBootsId).toBe('boots-varzea');

    const reEquip = equipBootsItem(boots2.career, 'boots-ouro');
    expect(reEquip.ok).toBe(true);
    expect(reEquip.career.player.equippedBootsId).toBe('boots-ouro');

    // Consumível de energia pode ser comprado e sobe energia
    const rec = purchaseStoreItem(reEquip.career, 'rec-isotonic');
    expect(rec.ok).toBe(true);
    expect(rec.career.player.energy).toBe(70);

    // Item de estilo de vida aumenta lifestylePct e relacionamento com parceiro(a)
    const life = purchaseStoreItem(rec.career, 'life-moto');
    expect(life.ok).toBe(true);
    expect(life.career.player.lifestylePct).toBeGreaterThan(
      rec.career.player.lifestylePct,
    );
    expect(life.career.player.relationships.partner).toBeGreaterThan(
      rec.career.player.relationships.partner,
    );
  });

  it('atualiza os 5 relacionamentos e paga bônus de patrocínio após partida oficial, além de migrar saves antigos', () => {
    const career = makeTestCareer();
    const fixture = getClubFixtureForRound(career.season, career.player.clubId, 1)!;
    const isHome = fixture.homeClubId === career.player.clubId;

    const after = completeCareerMatch(career, {
      fixtureId: fixture.id,
      homeGoals: isHome ? 3 : 0,
      awayGoals: isHome ? 0 : 3,
      userGoals: 2,
      userAssists: 1,
      userRating: 9.0,
    });

    expect(after.player.relationships.coach).toBeGreaterThan(
      career.player.relationships.coach,
    );
    expect(after.player.relationships.teammates).toBeGreaterThan(
      career.player.relationships.teammates,
    );
    expect(after.player.relationships.fans).toBeGreaterThan(
      career.player.relationships.fans,
    );
    expect(after.player.relationships.sponsor).toBeGreaterThan(
      career.player.relationships.sponsor,
    );
    expect(after.lastMatchSummary?.sponsorBonus).toBeGreaterThan(0);
    expect(after.socialActionsThisWeek).toBe(0);

    // Migração segura de save antigo sem campos Sprint 4
    const legacy = {
      ...career,
      socialActionsThisWeek: undefined,
      player: {
        ...career.player,
        lifestylePct: undefined,
        relationships: undefined,
        inventory: undefined,
        equippedBootsId: undefined,
      },
    } as unknown as ReturnType<typeof makeTestCareer>;
    const migrated = normalizeCareerState(legacy);
    expect(migrated.player.relationships.coach).toBe(55);
    expect(migrated.player.inventory).toEqual([]);
    expect(migrated.socialActionsThisWeek).toBe(0);
  });

  it('4.2 — resolve dilema semanal aplicando efeitos e evita repetir o mesmo dilema na semana seguinte', () => {
    const career = makeTestCareer();
    expect(career.activeDilemmaId).not.toBeNull();
    const dilemma = getDilemmaById(career.activeDilemmaId!)!;
    expect(dilemma).toBeDefined();
    expect(DILEMMA_CATALOG.length).toBeGreaterThanOrEqual(8);

    const firstChoice = dilemma.choices[0];
    const resolved = resolveWeeklyDilemma(career, firstChoice.id);
    expect(resolved.ok).toBe(true);
    expect(resolved.career.activeDilemmaId).toBeNull();
    expect(resolved.career.lastDilemmaId).toBe(dilemma.id);
    expect(resolved.outcomeText).toBe(firstChoice.outcomeText);

    const nextDilemma = pickWeeklyDilemma(2, 2026, dilemma.id);
    expect(nextDilemma.id).not.toBe(dilemma.id);
  });

  it('4.3 — gera edição da Gazeta da Bola com manchete dinâmica após a rodada', () => {
    const career = makeTestCareer();
    expect(generatePostRoundNewspaper(career)).toBeNull();

    const fixture = getClubFixtureForRound(career.season, career.player.clubId, 1)!;
    const isHome = fixture.homeClubId === career.player.clubId;
    const after = completeCareerMatch(career, {
      fixtureId: fixture.id,
      homeGoals: isHome ? 3 : 0,
      awayGoals: isHome ? 0 : 3,
      userGoals: 3,
      userAssists: 0,
      userRating: 9.4,
    });

    const edition = generatePostRoundNewspaper(after);
    expect(edition).not.toBeNull();
    expect(edition!.paperName).toBe('GAZETA DA BOLA');
    expect(edition!.round).toBe(1);
    expect(edition!.mainHeadline).toContain('3 GOLS');
    expect(edition!.roundHighlights.length).toBeGreaterThanOrEqual(2);
  });

  it('4.4 — serializa/importa JSON com validação rigorosa e gera resumo de slot', () => {
    const career = makeTestCareer();
    const json = serializeCareerToJson(career);
    const parsed = parseCareerFromJson(json);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.career.player.name).toBe(career.player.name);
      expect(parsed.career.season.fixtures).toHaveLength(240);
    }

    const bad = parseCareerFromJson('{"invalido": true}');
    expect(bad.ok).toBe(false);

    const summary = summarizeSaveSlot('slot-2', career, '2026-12-11T15:00:00Z');
    expect(summary.empty).toBe(false);
    expect(summary.playerName).toBe(career.player.name);
    expect(summarizeSaveSlot('slot-3', null).empty).toBe(true);
  });
});
