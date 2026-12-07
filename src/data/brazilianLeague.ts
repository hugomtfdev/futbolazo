export interface ClubSeed {
  id: string;
  name: string;
  shortName: string;
  city: string;
  state: string;
  primaryColor: string;
  secondaryColor: string;
  overall: number;
}

/**
 * Semente inicial de clubes fictícios inspirados no futebol brasileiro (Série D).
 * Será expandida para 16 clubes completos na Sprint 3.
 */
export const SERIES_D_PREVIEW_CLUBS: ClubSeed[] = [
  {
    id: 'atletico-serra',
    name: 'Atlético da Serra',
    shortName: 'ATS',
    city: 'Caxias do Sul',
    state: 'RS',
    primaryColor: '#15803d',
    secondaryColor: '#f8fafc',
    overall: 52,
  },
  {
    id: 'estrela-norte',
    name: 'Estrela do Norte FC',
    shortName: 'ENF',
    city: 'Belém',
    state: 'PA',
    primaryColor: '#1d4ed8',
    secondaryColor: '#facc15',
    overall: 50,
  },
  {
    id: 'uniao-cerrado',
    name: 'União do Cerrado',
    shortName: 'UCE',
    city: 'Goiânia',
    state: 'GO',
    primaryColor: '#dc2626',
    secondaryColor: '#111827',
    overall: 54,
  },
  {
    id: 'porto-alegre-sc',
    name: 'Real Litoral EC',
    shortName: 'RLE',
    city: 'Santos',
    state: 'SP',
    primaryColor: '#f8fafc',
    secondaryColor: '#0f172a',
    overall: 55,
  },
];
