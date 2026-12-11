import { type SkillKey } from '@/simulation/career';

/**
 * Sprint 4.1 — Vida Fora de Campo: 5 Relacionamentos & Loja de Estilo de Vida/Equipamentos.
 * Módulo 100% puro (zero DOM, zero Canvas).
 */

export type RelationshipKey =
  | 'coach'
  | 'teammates'
  | 'fans'
  | 'partner'
  | 'sponsor';

export type CareerRelationships = Record<RelationshipKey, number>;

export const RELATIONSHIP_ORDER: readonly RelationshipKey[] = [
  'coach',
  'teammates',
  'fans',
  'partner',
  'sponsor',
];

export const RELATIONSHIP_META: Record<
  RelationshipKey,
  {
    label: string;
    effectDesc: string;
    actionLabel: string;
    actionCost: number;
    actionEnergy: number;
    actionGain: number;
  }
> = {
  coach: {
    label: 'Técnico',
    effectDesc: 'Define seu status no elenco (Reserva → Titular → Capitão)',
    actionLabel: 'Reunião Tática',
    actionCost: 0,
    actionEnergy: 8,
    actionGain: 6,
  },
  teammates: {
    label: 'Companheiros',
    effectDesc: 'Aumenta a frequência com que tocam a bola para você em campo',
    actionLabel: 'Resenha c/ Elenco',
    actionCost: 120,
    actionEnergy: 5,
    actionGain: 8,
  },
  fans: {
    label: 'Torcida',
    effectDesc: 'Impulsiona sua fama, moral e valor de mercado',
    actionLabel: 'Autógrafos / Live',
    actionCost: 0,
    actionEnergy: 10,
    actionGain: 7,
  },
  partner: {
    label: 'Parceiro(a)',
    effectDesc: 'Sustenta felicidade e estabilidade emocional na semana',
    actionLabel: 'Jantar Especial',
    actionCost: 180,
    actionEnergy: 0,
    actionGain: 10,
  },
  sponsor: {
    label: 'Patrocinador',
    effectDesc: 'Gera bônus em dinheiro vivo a cada partida oficial',
    actionLabel: 'Evento da Marca',
    actionCost: 0,
    actionEnergy: 12,
    actionGain: 8,
  },
};

export function createInitialRelationships(): CareerRelationships {
  return {
    coach: 55,
    teammates: 58,
    fans: 45,
    partner: 60,
    sponsor: 35,
  };
}

export type SquadStatus = 'Reserva' | 'Titular' | 'Capitão';

export function getSquadStatus(coachRel: number): SquadStatus {
  if (coachRel >= 78) return 'Capitão';
  if (coachRel >= 42) return 'Titular';
  return 'Reserva';
}

/**
 * Converte o relacionamento com Companheiros (0..100) em `userPassPriorityBonus`
 * usado pela IA 3.0 (`utilityBrain.ts`) para decidir quando tocar para o usuário.
 */
export function computeTeammatePassBonus(teammatesRel: number): number {
  const norm = Math.max(0, Math.min(100, teammatesRel)) / 100;
  // 0 -> +0.06 (quase ignorado), 58 -> +0.29, 100 -> +0.46
  return Math.round((0.06 + norm * 0.4) * 1000) / 1000;
}

/** Bônus fixo por partida pago pelo patrocinador conforme relação (0..100). */
export function computeSponsorMatchBonus(sponsorRel: number): number {
  if (sponsorRel < 25) return 0;
  return Math.round((sponsorRel - 15) * 4.5);
}

export type StoreCategory = 'boots' | 'recovery' | 'lifestyle';

export interface StoreItem {
  id: string;
  name: string;
  category: StoreCategory;
  price: number;
  description: string;
  /** Bônus de atributos quando equipado (chuteiras) */
  skillBonuses?: Partial<Record<SkillKey, number>>;
  /** Ganho imediato ao comprar (recuperação / estilo de vida) */
  energyGain?: number;
  happinessGain?: number;
  lifestyleGain?: number;
  partnerGain?: number;
  fansGain?: number;
  /** Itens consumíveis podem ser comprados várias vezes; equipamentos/bens são únicos */
  consumable?: boolean;
}

export const STORE_ITEMS: readonly StoreItem[] = [
  {
    id: 'boots-varzea',
    name: 'Chuteira Clássica Couro',
    category: 'boots',
    price: 900,
    description: 'Leve e firme: +2 Passe e +2 Drible em campo.',
    skillBonuses: { passing: 2, dribbling: 2 },
  },
  {
    id: 'boots-veloz',
    name: 'Chuteira Relâmpago Pro',
    category: 'boots',
    price: 2_200,
    description: 'Travas de velocidade: +4 Velocidade e +2 Chute.',
    skillBonuses: { pace: 4, shooting: 2 },
  },
  {
    id: 'boots-ouro',
    name: 'Chuteira Ouro Canarinho',
    category: 'boots',
    price: 4_500,
    description: 'Edição de elite: +4 Chute, +4 Curva e +3 Drible.',
    skillBonuses: { shooting: 4, curve: 4, dribbling: 3 },
  },
  {
    id: 'rec-isotonic',
    name: 'Kit Isotônico & Gelo',
    category: 'recovery',
    price: 160,
    description: 'Recupera +20% de energia imediatamente.',
    energyGain: 20,
    consumable: true,
  },
  {
    id: 'rec-massagem',
    name: 'Massagem Desportiva VIP',
    category: 'recovery',
    price: 380,
    description: 'Recupera +45% de energia e +4 de felicidade.',
    energyGain: 45,
    happinessGain: 4,
    consumable: true,
  },
  {
    id: 'life-console',
    name: 'Console & Setup Gamer',
    category: 'lifestyle',
    price: 1_400,
    description: 'Lazer em casa: +10% Estilo de Vida e +8 Felicidade.',
    lifestyleGain: 10,
    happinessGain: 8,
  },
  {
    id: 'life-moto',
    name: 'Moto Urbana Esportiva',
    category: 'lifestyle',
    price: 3_600,
    description: 'Status e mobilidade: +16% Estilo de Vida, +6 Parceiro(a) e +5 Torcida.',
    lifestyleGain: 16,
    happinessGain: 8,
    partnerGain: 6,
    fansGain: 5,
  },
  {
    id: 'life-ap',
    name: 'Apartamento Decorado',
    category: 'lifestyle',
    price: 8_500,
    description: 'Conforto de craque: +28% Estilo de Vida, +12 Parceiro(a) e +10 Felicidade.',
    lifestyleGain: 28,
    happinessGain: 10,
    partnerGain: 12,
  },
];

export function getStoreItemById(id: string): StoreItem | undefined {
  return STORE_ITEMS.find((item) => item.id === id);
}
