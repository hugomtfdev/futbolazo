import {
  DIVISION_META,
  getClubById,
  type ClubDefinition,
} from '@/data/brazilianLeague';
import { type CareerState } from '@/simulation/career';
import {
  computeStandings,
  computeTopScorers,
  getRoundFixtures,
  getSeasonClubs,
} from '@/simulation/leagueEngine';

/**
 * Sprint 4.3 — Jornal Esportivo Pós-Rodada ("Gazeta da Bola").
 * Módulo 100% puro (zero DOM, zero Canvas): gera manchetes dinâmicas a partir
 * do resultado real do atleta, da rodada e da classificação da Série D.
 */

export interface NewspaperEdition {
  round: number;
  paperName: string;
  mainHeadline: string;
  subHeadline: string;
  playerSpotlight: string;
  roundHighlights: string[];
}

export function generatePostRoundNewspaper(
  career: CareerState,
  clubs?: readonly ClubDefinition[],
): NewspaperEdition | null {
  const summary = career.lastMatchSummary;
  if (!summary) return null;

  const { player, season } = career;
  const activeClubs = clubs ?? getSeasonClubs(season);
  const divLabel = DIVISION_META[season.division].shortName;
  const userClub = getClubById(player.clubId, activeClubs) ?? activeClubs[0];
  const oppId =
    summary.homeClubId === player.clubId ? summary.awayClubId : summary.homeClubId;
  const oppClub = getClubById(oppId, activeClubs) ?? activeClubs[1];

  const standings = computeStandings(season, activeClubs);
  const userRank = Math.max(
    1,
    standings.findIndex((r) => r.clubId === player.clubId) + 1,
  );
  const leader = standings[0];
  const topScorer = computeTopScorers(season, activeClubs, 1)[0];

  const scoreText = `${getClubById(summary.homeClubId, activeClubs)?.shortName ?? 'CAS'} ${summary.homeGoals}×${summary.awayGoals} ${getClubById(summary.awayClubId, activeClubs)?.shortName ?? 'VIS'}`;

  let mainHeadline: string;
  let subHeadline: string;

  if (summary.userGoals >= 3) {
    mainHeadline = `NOITE HISTÓRICA! ${player.name.toUpperCase()} FAZ ${summary.userGoals} GOLS E INCENDEIA A ${divLabel.toUpperCase()}!`;
    subHeadline = `Com nota ${summary.userRating.toFixed(1)}, a joia de ${player.age} anos comanda o ${userClub.name} (${scoreText}).`;
  } else if (summary.userRating >= 8.2 && summary.outcome === 'V') {
    mainHeadline = `SHOW DE ${player.name.toUpperCase()}! ${userClub.name.toUpperCase()} BATE O ${oppClub.shortName}!`;
    subHeadline = `Atuação de gala (${summary.userRating.toFixed(1)}) leva o ${userClub.shortName} ao ${userRank}º lugar da ${divLabel}.`;
  } else if (summary.outcome === 'V') {
    mainHeadline = `${userClub.name.toUpperCase()} VENCE O ${oppClub.name.toUpperCase()} E EMBALA NA ${divLabel.toUpperCase()}!`;
    subHeadline = `Placar de ${scoreText} coloca o clube na ${userRank}ª posição após a Rodada ${summary.round}.`;
  } else if (summary.outcome === 'E') {
    mainHeadline = `TUDO IGUAL! ${userClub.shortName} E ${oppClub.shortName} EMPATAM EM JOGO DISPUTADO`;
    subHeadline = `Em ${scoreText}, ${player.name} recebeu nota ${summary.userRating.toFixed(1)} na avaliação da imprensa.`;
  } else {
    mainHeadline = `TROPEÇO DO ${userClub.name.toUpperCase()}: ${oppClub.name.toUpperCase()} LEVA A MELHOR`;
    subHeadline = `Após o revés (${scoreText}), o ${userClub.shortName} fica em ${userRank}º e busca reação na próxima rodada.`;
  }

  const playerSpotlight =
    summary.userGoals > 0 || summary.userAssists > 0
      ? `${player.name} (#${player.appearance.jerseyNumber}) brilhou com ${summary.userGoals} gol(s), ${summary.userAssists} assistência(s) e nota ${summary.userRating.toFixed(1)}.`
      : `${player.name} (#${player.appearance.jerseyNumber}) fechou a partida com nota ${summary.userRating.toFixed(1)} pelo ${userClub.shortName}.`;

  const roundFixtures = getRoundFixtures(season, summary.round).filter(
    (f) => f.played,
  );
  const biggestMatch = [...roundFixtures].sort(
    (a, b) => b.homeGoals + b.awayGoals - (a.homeGoals + a.awayGoals),
  )[0];

  const roundHighlights: string[] = [];
  if (leader) {
    roundHighlights.push(
      `Liderança (${divLabel}): ${leader.clubName} soma ${leader.points} pts (${leader.wins}V, SG ${leader.goalDiff >= 0 ? '+' : ''}${leader.goalDiff}).`,
    );
  }
  if (biggestMatch) {
    const h = getClubById(biggestMatch.homeClubId, activeClubs)?.shortName ?? 'CAS';
    const a = getClubById(biggestMatch.awayClubId, activeClubs)?.shortName ?? 'VIS';
    roundHighlights.push(
      `Jogo mais movimentado da rodada: ${h} ${biggestMatch.homeGoals}×${biggestMatch.awayGoals} ${a}.`,
    );
  }
  if (topScorer) {
    roundHighlights.push(
      `Artilharia da ${divLabel}: ${topScorer.playerName} (${topScorer.clubShortName}) lidera com ${topScorer.goals} gol(s).`,
    );
  }

  return {
    round: summary.round,
    paperName: 'GAZETA DA BOLA',
    mainHeadline,
    subHeadline,
    playerSpotlight,
    roundHighlights,
  };
}
