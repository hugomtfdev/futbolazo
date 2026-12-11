import {
  ALL_CLUBS,
  DIVISION_META,
  getClubById,
  getClubDivision,
  getClubsByDivision,
  type ClubDefinition,
  type LeagueDivision,
} from '@/data/brazilianLeague';
import {
  computeAverageRating,
  computeMarketValue,
  computeOverall,
  formatBrl,
  type CareerPlayer,
} from '@/simulation/career';

/**
 * Sprint 5.2 — Motor puro de Mercado de Transferências, Agentes & Negociação de Contratos.
 * Zero DOM, zero Canvas, 100% determinístico por seed.
 */

export type AgentTierId = 'none' | 'local' | 'national' | 'elite';

export interface AgentDefinition {
  id: AgentTierId;
  name: string;
  agency: string;
  hireCost: number;
  commissionPct: number;
  /** Bônus percentual no teto salarial/luvas aceito pelos clubes */
  negotiationBoostPct: number;
  /** Rodadas extras de paciência na negociação */
  extraPatience: number;
  minOvr: number;
  minFame: number;
  description: string;
}

export interface PlayerContract {
  seasonsRemaining: number;
  goalBonus: number;
  signingBonus: number;
  releaseClause: number;
}

export type TransferOfferStatus =
  | 'pending'
  | 'negotiating'
  | 'accepted'
  | 'rejected'
  | 'withdrawn';

export interface TransferOffer {
  id: string;
  clubId: string;
  clubName: string;
  clubShortName: string;
  division: LeagueDivision;
  clubOverall: number;
  isRenewal: boolean;
  offeredWage: number;
  offeredGoalBonus: number;
  offeredSigningBonus: number;
  contractSeasons: number;
  maxWage: number;
  maxGoalBonus: number;
  maxSigningBonus: number;
  patience: number;
  maxPatience: number;
  status: TransferOfferStatus;
  lastClubResponse: string;
  createdWeek: number;
}

export interface CounterOfferTerms {
  wage: number;
  goalBonus: number;
  signingBonus: number;
  contractSeasons: number;
}

export const AGENTS_CATALOG: readonly AgentDefinition[] = [
  {
    id: 'none',
    name: 'Sem Empresário',
    agency: 'Negociação Direta',
    hireCost: 0,
    commissionPct: 0,
    negotiationBoostPct: 0,
    extraPatience: 0,
    minOvr: 0,
    minFame: 0,
    description: 'Você negocia por conta própria. Zero comissão, mas menos poder de barganha.',
  },
  {
    id: 'local',
    name: 'Zé Roberto',
    agency: 'ZR Sports Regional',
    hireCost: 800,
    commissionPct: 5,
    negotiationBoostPct: 8,
    extraPatience: 1,
    minOvr: 0,
    minFame: 0,
    description: 'Bom trânsito nas Séries D e C. +8% teto de contrato e +1 rodada de negociação.',
  },
  {
    id: 'national',
    name: 'Carla Mendes',
    agency: 'Brasil Pro Gestão',
    hireCost: 4_500,
    commissionPct: 8,
    negotiationBoostPct: 16,
    extraPatience: 2,
    minOvr: 56,
    minFame: 28,
    description: 'Abre portas na Série B e C. +16% teto de contrato e +2 rodadas de negociação.',
  },
  {
    id: 'elite',
    name: 'Dr. Ricardo Silva',
    agency: 'Mendes & Silva Elite',
    hireCost: 15_000,
    commissionPct: 10,
    negotiationBoostPct: 25,
    extraPatience: 2,
    minOvr: 68,
    minFame: 52,
    description: 'Acesso direto aos gigantes da Série A. +25% teto de contrato e luvas turbinadas.',
  },
];

const DIVISION_ORDER: readonly LeagueDivision[] = ['D', 'C', 'B', 'A'];

export function getAgentById(id: AgentTierId): AgentDefinition {
  return AGENTS_CATALOG.find((a) => a.id === id) ?? AGENTS_CATALOG[0];
}

export function createInitialContract(
  division: LeagueDivision = 'D',
  weeklyWage?: number,
): PlayerContract {
  const baseWage = weeklyWage ?? DIVISION_META[division].baseWeeklyWage;
  const goalBonus = Math.max(40, Math.round(baseWage * 0.09 / 10) * 10);
  return {
    seasonsRemaining: 2,
    goalBonus,
    signingBonus: 0,
    releaseClause: Math.max(40_000, baseWage * 140),
  };
}

export function isTransferWindowOpen(
  currentRound: number,
  seasonFinished: boolean,
): boolean {
  return seasonFinished || (currentRound >= 14 && currentRound <= 17);
}

function deterministicHash(seed: number): number {
  let x = (seed ^ 0x9e3779b9) >>> 0;
  x = Math.imul(x ^ (x >>> 16), 0x85ebca6b) >>> 0;
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35) >>> 0;
  return ((x ^ (x >>> 16)) >>> 0) / 4294967296;
}

function roundToStep(value: number, step: number): number {
  return Math.max(step, Math.round(value / step) * step);
}

function buildOfferForClub(params: {
  club: ClubDefinition;
  division: LeagueDivision;
  player: CareerPlayer;
  agent: AgentDefinition;
  isRenewal: boolean;
  week: number;
  seed: number;
}): TransferOffer {
  const { club, division, player, agent, isRenewal, week, seed } = params;
  const ovr = computeOverall(player.skills);
  const avgRating = computeAverageRating(player.seasonStats);
  const divBaseWage = DIVISION_META[division].baseWeeklyWage;

  // Fator de mérito: OVR, fama e fase atual na temporada
  const ovrFactor = Math.max(0.75, 0.88 + (ovr - club.overall) * 0.025);
  const formFactor = 0.92 + Math.max(0, avgRating - 6.2) * 0.14;
  const fameFactor = 1 + player.fame * 0.004;
  const rngFactor = 0.94 + deterministicHash(seed) * 0.14;

  const rawWage = divBaseWage * ovrFactor * formFactor * fameFactor * rngFactor;
  const offeredWage = roundToStep(
    Math.max(
      isRenewal ? Math.round(player.weeklyWage * 1.05) : Math.round(divBaseWage * 0.85),
      rawWage,
    ),
    25,
  );

  const offeredGoalBonus = roundToStep(offeredWage * 0.11, 10);
  const marketVal = computeMarketValue(player);
  const offeredSigningBonus = roundToStep(
    Math.max(
      divBaseWage * (isRenewal ? 1.5 : 2.5),
      marketVal * (isRenewal ? 0.012 : 0.02),
    ),
    100,
  );

  const agentBoost = 1 + agent.negotiationBoostPct / 100;
  const maxWage = roundToStep(offeredWage * (1.22 * agentBoost), 25);
  const maxGoalBonus = roundToStep(offeredGoalBonus * (1.35 * agentBoost), 10);
  const maxSigningBonus = roundToStep(offeredSigningBonus * (1.3 * agentBoost), 100);
  const maxPatience = 2 + agent.extraPatience;

  const contractSeasons = isRenewal ? 2 : deterministicHash(seed + 7) > 0.5 ? 2 : 3;

  return {
    id: `${isRenewal ? 'ren' : 'trf'}-${club.id}-w${week}`,
    clubId: club.id,
    clubName: club.name,
    clubShortName: club.shortName,
    division,
    clubOverall: club.overall,
    isRenewal,
    offeredWage,
    offeredGoalBonus,
    offeredSigningBonus,
    contractSeasons,
    maxWage,
    maxGoalBonus,
    maxSigningBonus,
    patience: maxPatience,
    maxPatience,
    status: 'pending',
    lastClubResponse: isRenewal
      ? `A diretoria do ${club.name} quer renovar seu vínculo por ${contractSeasons} temporadas.`
      : `O ${club.name} (${DIVISION_META[division].shortName}) oficializou proposta para contar com você!`,
    createdWeek: week,
  };
}

/**
 * Gera de 2 a 4 propostas realistas de clubes (mais oferta de renovação quando aplicável),
 * respeitando OVR, fama, nota média e alcance do agente contratado.
 */
export function generateTransferOffers(params: {
  player: CareerPlayer;
  currentDivision: LeagueDivision;
  agentId: AgentTierId;
  week: number;
  seasonYear: number;
  seasonFinished: boolean;
  seedOffset?: number;
}): TransferOffer[] {
  const {
    player,
    currentDivision,
    agentId,
    week,
    seasonYear,
    seasonFinished,
    seedOffset = 0,
  } = params;

  const agent = getAgentById(agentId);
  const ovr = computeOverall(player.skills);
  const avgRating = computeAverageRating(player.seasonStats);
  const divIdx = DIVISION_ORDER.indexOf(currentDivision);
  const offers: TransferOffer[] = [];

  // 1. Renovação do clube atual se fim de temporada ou último ano de contrato
  const currentClub = getClubById(player.clubId, ALL_CLUBS);
  const seasonsLeft = player.contract?.seasonsRemaining ?? 2;
  if (currentClub && (seasonFinished || seasonsLeft <= 1)) {
    offers.push(
      buildOfferForClub({
        club: currentClub,
        division: currentDivision,
        player,
        agent,
        isRenewal: true,
        week,
        seed: seasonYear * 97 + week * 13 + seedOffset,
      }),
    );
  }

  // 2. Define quais divisões podem sondar o jogador
  const targetDivisions: LeagueDivision[] = [currentDivision];
  const canStepUp =
    divIdx < DIVISION_ORDER.length - 1 &&
    (ovr >= 52 + divIdx * 9 ||
      avgRating >= 7.2 ||
      player.fame >= 24 + divIdx * 16 ||
      agent.id === 'national' ||
      agent.id === 'elite');
  if (canStepUp) {
    targetDivisions.push(DIVISION_ORDER[divIdx + 1]);
  }
  if (
    divIdx + 2 < DIVISION_ORDER.length &&
    agent.id === 'elite' &&
    (ovr >= 66 || player.fame >= 50)
  ) {
    targetDivisions.push(DIVISION_ORDER[divIdx + 2]);
  }

  // Coleta clubes candidatos excluindo o clube atual
  const candidates: Array<{ club: ClubDefinition; division: LeagueDivision; score: number }> = [];
  for (const div of targetDivisions) {
    const clubs = getClubsByDivision(div);
    for (let i = 0; i < clubs.length; i++) {
      const club = clubs[i];
      if (club.id === player.clubId) continue;
      // Afinidade: clubes próximos ao OVR do atleta (+ bônus para divisão acima)
      const ovrGap = Math.abs(club.overall - (ovr + 3));
      const divBonus = div !== currentDivision ? 6 : 0;
      const noise = deterministicHash(seasonYear * 31 + week * 19 + i * 7 + seedOffset * 41) * 12;
      candidates.push({
        club,
        division: div,
        score: 40 - ovrGap + divBonus + noise,
      });
    }
  }

  candidates.sort((a, b) => b.score - a.score);

  const maxNewOffers = agent.id === 'elite' ? 4 : agent.id === 'national' ? 3 : 2;
  const pickedIds = new Set<string>([player.clubId]);
  let pickedCount = 0;

  for (let i = 0; i < candidates.length && pickedCount < maxNewOffers; i++) {
    const entry = candidates[i];
    if (pickedIds.has(entry.club.id)) continue;
    pickedIds.add(entry.club.id);
    offers.push(
      buildOfferForClub({
        club: entry.club,
        division: entry.division,
        player,
        agent,
        isRenewal: false,
        week,
        seed: seasonYear * 137 + week * 29 + i * 17 + seedOffset * 53,
      }),
    );
    pickedCount++;
  }

  return offers;
}

/**
 * Avalia uma contraproposta do jogador frente ao teto secreto do clube e à paciência restante.
 */
export function evaluateCounterOffer(
  offer: TransferOffer,
  terms: CounterOfferTerms,
): { offer: TransferOffer; outcome: 'accepted_terms' | 'countered' | 'withdrawn' } {
  if (offer.status === 'withdrawn' || offer.status === 'rejected' || offer.status === 'accepted') {
    return { offer, outcome: 'withdrawn' };
  }

  const reqWage = Math.max(100, Math.round(terms.wage));
  const reqBonus = Math.max(0, Math.round(terms.goalBonus));
  const reqSigning = Math.max(0, Math.round(terms.signingBonus));
  const reqSeasons = Math.max(1, Math.min(4, Math.round(terms.contractSeasons)));

  const wageRatio = reqWage / Math.max(1, offer.maxWage);
  const bonusRatio = offer.maxGoalBonus > 0 ? reqBonus / offer.maxGoalBonus : 1;
  const signingRatio = offer.maxSigningBonus > 0 ? reqSigning / offer.maxSigningBonus : 1;

  // Peso composto: salário pesa mais (60%), luvas (25%) e bônus/gol (15%)
  const compositeRatio = wageRatio * 0.6 + signingRatio * 0.25 + bonusRatio * 0.15;

  // 1. Dentro do teto -> Clube aceita imediatamente os novos termos!
  if (compositeRatio <= 1.0 && wageRatio <= 1.04) {
    return {
      outcome: 'accepted_terms',
      offer: {
        ...offer,
        offeredWage: reqWage,
        offeredGoalBonus: reqBonus,
        offeredSigningBonus: reqSigning,
        contractSeasons: reqSeasons,
        status: 'negotiating',
        lastClubResponse: `A diretoria do ${offer.clubName} concordou com seus termos (${formatBrl(reqWage)}/sem)! Basta assinar.`,
      },
    };
  }

  const nextPatience = offer.patience - 1;

  // 2. Pedido abusivo (> 26% acima do teto) ou paciência zerada -> Diretoria retira proposta
  if (compositeRatio > 1.26 || nextPatience <= 0) {
    return {
      outcome: 'withdrawn',
      offer: {
        ...offer,
        patience: 0,
        status: 'withdrawn',
        lastClubResponse: `A diretoria do ${offer.clubName} considerou a pedida fora da realidade e encerrou a negociação.`,
      },
    };
  }

  // 3. Contraproposta intermediária: clube sobe até ~70% do caminho em direção ao teto
  const counterWage = roundToStep(
    Math.min(offer.maxWage, Math.max(offer.offeredWage, (offer.offeredWage + Math.min(reqWage, offer.maxWage)) * 0.58)),
    25,
  );
  const counterBonus = roundToStep(
    Math.min(offer.maxGoalBonus, Math.max(offer.offeredGoalBonus, (offer.offeredGoalBonus + Math.min(reqBonus, offer.maxGoalBonus)) * 0.6)),
    10,
  );
  const counterSigning = roundToStep(
    Math.min(offer.maxSigningBonus, Math.max(offer.offeredSigningBonus, (offer.offeredSigningBonus + Math.min(reqSigning, offer.maxSigningBonus)) * 0.6)),
    100,
  );

  return {
    outcome: 'countered',
    offer: {
      ...offer,
      offeredWage: counterWage,
      offeredGoalBonus: counterBonus,
      offeredSigningBonus: counterSigning,
      contractSeasons: reqSeasons,
      patience: nextPatience,
      status: 'negotiating',
      lastClubResponse: `O ${offer.clubName} fez uma contraproposta: ${formatBrl(counterWage)}/sem + ${formatBrl(counterSigning)} de luvas.`,
    },
  };
}

export function computeNetSigningBonus(
  grossSigningBonus: number,
  agentId: AgentTierId,
): { net: number; commission: number } {
  const agent = getAgentById(agentId);
  const commission = Math.round((grossSigningBonus * agent.commissionPct) / 100);
  return {
    net: Math.max(0, grossSigningBonus - commission),
    commission,
  };
}

export function getClubDivisionSafe(clubId: string): LeagueDivision {
  return getClubDivision(clubId);
}
