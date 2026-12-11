import { type RelationshipKey } from '@/simulation/careerLife';

/**
 * Sprint 4.2 — Motor de Dilemas e Eventos Semanais (DNA NSS 5, ambientação brasileira).
 * Módulo 100% puro (zero DOM, zero Canvas).
 */

export interface DilemmaEffects {
  money?: number;
  energy?: number;
  happiness?: number;
  fame?: number;
  relationships?: Partial<Record<RelationshipKey, number>>;
}

export interface DilemmaChoice {
  id: string;
  label: string;
  summary: string;
  outcomeText: string;
  effects: DilemmaEffects;
}

export interface WeeklyDilemma {
  id: string;
  title: string;
  category: 'imprensa' | 'elenco' | 'tecnico' | 'patrocinio' | 'pessoal';
  prompt: string;
  choices: readonly DilemmaChoice[];
}

export const DILEMMA_CATALOG: readonly WeeklyDilemma[] = [
  {
    id: 'coletiva-pos-jogo',
    title: 'Coletiva na Zona Mista',
    category: 'imprensa',
    prompt:
      'Um repórter pergunta ao vivo quem foi o responsável pelo desempenho do time na última rodada.',
    choices: [
      {
        id: 'elogiar-grupo',
        label: 'Elogiar o grupo e o técnico',
        summary: '+6 Companheiros, +5 Técnico, +2 Fama',
        outcomeText: 'Sua postura coletiva caiu muito bem no vestiário.',
        effects: { fame: 2, relationships: { teammates: 6, coach: 5 } },
      },
      {
        id: 'chamar-responsa',
        label: 'Assumir protagonismo diante das câmeras',
        summary: '+6 Torcida, +5 Fama, -3 Companheiros',
        outcomeText: 'A torcida vibrou com sua confiança, mas parte do elenco torceu o nariz.',
        effects: { fame: 5, relationships: { fans: 6, teammates: -3 } },
      },
    ],
  },
  {
    id: 'festa-vespera',
    title: 'Convite para Festa na Cidade',
    category: 'pessoal',
    prompt:
      'Amigos te chamam para uma festa badalada na noite anterior ao treino de apronto.',
    choices: [
      {
        id: 'ficar-concentrado',
        label: 'Ficar em casa e descansar',
        summary: '+10% Energia, +6 Técnico, -4 Parceiro(a)',
        outcomeText: 'Você chegou voando no treino e o técnico elogiou seu profissionalismo.',
        effects: { energy: 10, relationships: { coach: 6, partner: -4 } },
      },
      {
        id: 'passar-rapido',
        label: 'Dar uma passada rápida',
        summary: '+6 Felicidade, +5 Parceiro(a), -8% Energia, -R$ 150',
        outcomeText: 'Você curtiu sem exagerar e manteve o clima ótimo fora de campo.',
        effects: { money: -150, energy: -8, happiness: 6, relationships: { partner: 5 } },
      },
      {
        id: 'virar-noite',
        label: 'Curtir até tarde no camarote',
        summary: '+12 Felicidade, +5 Torcida, -18% Energia, -8 Técnico, -R$ 320',
        outcomeText: 'Fotos vazaram nas redes — a torcida riu, mas o técnico ficou furioso.',
        effects: {
          money: -320,
          energy: -18,
          happiness: 12,
          fame: 3,
          relationships: { fans: 5, coach: -8 },
        },
      },
    ],
  },
  {
    id: 'treino-extra-faltas',
    title: 'Sessão Extra de Bolas Paradas',
    category: 'tecnico',
    prompt:
      'O auxiliar técnico te convida para ficar 40 minutos extras treinando faltas e finalizações.',
    choices: [
      {
        id: 'aceitar-extra',
        label: 'Aceitar o treino extra',
        summary: '+8 Técnico, +4 Companheiros, -12% Energia',
        outcomeText: 'Sua dedicação impressionou a comissão técnica.',
        effects: { energy: -12, relationships: { coach: 8, teammates: 4 } },
      },
      {
        id: 'poupar-musculatura',
        label: 'Explicar que prefere poupar o físico',
        summary: '+8% Energia, -3 Técnico',
        outcomeText: 'Você preservou as pernas para o jogo, mas o técnico esperava mais empenho.',
        effects: { energy: 8, relationships: { coach: -3 } },
      },
    ],
  },
  {
    id: 'acao-patrocinador',
    title: 'Campanha Relâmpago da Marca',
    category: 'patrocinio',
    prompt:
      'Seu patrocinador quer gravar um comercial de 2 horas para as redes sociais antes da rodada.',
    choices: [
      {
        id: 'gravar-comercial',
        label: 'Gravar o comercial',
        summary: '+R$ 550, +9 Patrocinador, +3 Fama, -10% Energia',
        outcomeText: 'A campanha bombou e o cachê caiu na conta na hora!',
        effects: { money: 550, energy: -10, fame: 3, relationships: { sponsor: 9 } },
      },
      {
        id: 'recusar-foco',
        label: 'Recusar para focar no jogo',
        summary: '+5 Técnico, -6 Patrocinador',
        outcomeText: 'O técnico gostou do foco, mas o patrocinador ficou frustrado.',
        effects: { relationships: { coach: 5, sponsor: -6 } },
      },
    ],
  },
  {
    id: 'churrasco-elenco',
    title: 'Churrasco de Integração do Elenco',
    category: 'elenco',
    prompt:
      'Os veteranos organizaram um churrasco para unir o elenco e pediram uma força na vaquinha.',
    choices: [
      {
        id: 'bancar-churrasco',
        label: 'Bancar a carne e a música',
        summary: '-R$ 260, +11 Companheiros, +6 Felicidade',
        outcomeText: 'O vestiário te abraçou — agora vão te procurar em toda jogada!',
        effects: { money: -260, happiness: 6, relationships: { teammates: 11 } },
      },
      {
        id: 'ajudar-simples',
        label: 'Contribuir com o básico',
        summary: '-R$ 80, +5 Companheiros',
        outcomeText: 'Resenha boa e clima leve com o grupo.',
        effects: { money: -80, relationships: { teammates: 5 } },
      },
    ],
  },
  {
    id: 'visita-escolinha',
    title: 'Visita à Escolinha do Bairro',
    category: 'imprensa',
    prompt:
      'Um projeto social da cidade pede sua presença para bater bola com a criançada.',
    choices: [
      {
        id: 'ir-escolinha',
        label: 'Participar e doar bolas',
        summary: '-R$ 140, +10 Torcida, +6 Felicidade, +4 Fama, -6% Energia',
        outcomeText: 'A cidade inteira aplaudiu seu gesto humilde!',
        effects: {
          money: -140,
          energy: -6,
          happiness: 6,
          fame: 4,
          relationships: { fans: 10 },
        },
      },
      {
        id: 'mandar-video',
        label: 'Enviar apenas um vídeo de apoio',
        summary: '+3 Torcida',
        outcomeText: 'As crianças gostaram do vídeo, mas esperavam te ver lá.',
        effects: { relationships: { fans: 3 } },
      },
    ],
  },
  {
    id: 'jantar-familia',
    title: 'Aniversário em Família',
    category: 'pessoal',
    prompt:
      'Há um jantar especial em família no mesmo horário de uma reunião opcional do patrocinador.',
    choices: [
      {
        id: 'priorizar-familia',
        label: 'Ir ao jantar em família',
        summary: '+10 Parceiro(a), +8 Felicidade, -4 Patrocinador',
        outcomeText: 'Noite inesquecível que renovou sua cabeça para a temporada.',
        effects: { happiness: 8, relationships: { partner: 10, sponsor: -4 } },
      },
      {
        id: 'ir-reuniao',
        label: 'Ir à reunião do patrocinador',
        summary: '+R$ 300, +8 Patrocinador, -7 Parceiro(a)',
        outcomeText: 'Negócios em alta, mas o clima em casa ficou frio.',
        effects: { money: 300, relationships: { sponsor: 8, partner: -7 } },
      },
    ],
  },
  {
    id: 'podcast-polemico',
    title: 'Convite para Podcast Esportivo',
    category: 'imprensa',
    prompt:
      'O maior podcast de futebol do estado quer te entrevistar sobre o momento do clube.',
    choices: [
      {
        id: 'entrevista-equilibrada',
        label: 'Dar entrevista diplomática',
        summary: '+4 Fama, +4 Torcida, +4 Patrocinador, -5% Energia',
        outcomeText: 'Você passou ótima imagem para torcedores e marcas.',
        effects: {
          energy: -5,
          fame: 4,
          relationships: { fans: 4, sponsor: 4 },
        },
      },
      {
        id: 'provocar-rival',
        label: 'Mandar recado quente para o próximo rival',
        summary: '+8 Fama, +8 Torcida, -4 Técnico',
        outcomeText: 'Viralizou no país inteiro! A torcida amou, mas o técnico pediu cautela.',
        effects: { fame: 8, relationships: { fans: 8, coach: -4 } },
      },
    ],
  },
];

/** Seleciona deterministicamente um dilema semanal evitando repetir o anterior. */
export function pickWeeklyDilemma(
  week: number,
  seedSalt: number,
  lastDilemmaId?: string | null,
): WeeklyDilemma {
  const hash = Math.abs((week * 2654435761 + seedSalt * 97) | 0);
  let idx = hash % DILEMMA_CATALOG.length;
  if (DILEMMA_CATALOG[idx].id === lastDilemmaId) {
    idx = (idx + 1) % DILEMMA_CATALOG.length;
  }
  return DILEMMA_CATALOG[idx];
}

export function getDilemmaById(id: string): WeeklyDilemma | undefined {
  return DILEMMA_CATALOG.find((d) => d.id === id);
}
