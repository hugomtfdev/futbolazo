import { useMemo, useState } from 'react';
import { Newspaper, RotateCcw, Save, Star } from 'lucide-react';
import {
  ALL_CLUBS,
  DIVISION_META,
  getClubById,
  getClubDivision,
  SERIES_D_CLUBS,
} from '@/data/brazilianLeague';
import { buildPresetProfile } from '@/engine/ai/aiPresets';
import {
  buildClubKitPalette,
  type MatchEngineConfig,
} from '@/engine/match/matchEngine';
import { BALL_STYLES } from '@/engine/renderer/arenaRenderer';
import {
  computeAverageRating,
  computeMarketValue,
  computeOverall,
  formatBrl,
  getEffectiveMatchSkills,
  getTrainingSpec,
  MAX_SOCIAL_ACTIONS_PER_WEEK,
  MAX_TRAININGS_PER_WEEK,
  POSITION_LABELS,
  RECOVERY_COST,
  RECOVERY_ENERGY_GAIN,
  SKILL_LABELS,
  SKILL_ORDER,
  type SkillKey,
} from '@/simulation/career';
import {
  computeSponsorMatchBonus,
  computeTeammatePassBonus,
  getSquadStatus,
  getStoreItemById,
  RELATIONSHIP_META,
  RELATIONSHIP_ORDER,
  STORE_ITEMS,
  type RelationshipKey,
  type StoreCategory,
} from '@/simulation/careerLife';
import { getDilemmaById } from '@/simulation/dilemmas';
import { generatePostRoundNewspaper } from '@/simulation/newspaper';
import {
  computeSeasonOutcome,
  computeStandings,
  computeTopScorers,
  getClubFixtureForRound,
  getRoundFixtures,
  getSeasonClubs,
} from '@/simulation/leagueEngine';
import { useGameStore } from '@/store/gameStore';
import { NewspaperModal } from '@/ui/components/NewspaperModal';
import { SaveManagerModal } from '@/ui/components/SaveManagerModal';
import { StadiumFrame, type MenuTabId } from '@/ui/components/StadiumFrame';
import { TransferNegotiationModal } from '@/ui/components/TransferNegotiationModal';
import {
  AGENTS_CATALOG,
  getAgentById,
  isTransferWindowOpen,
  type AgentTierId,
} from '@/simulation/transfers';
import {
  BRAZIL_NATIONAL_TEAM,
  CUP_STAGE_LABELS,
  CUP_STAGE_ORDER,
  CUP_STAGE_PRIZE,
  CUP_STAGE_UNLOCK_ROUND,
  evaluateNationalCallUpEligibility,
  getUserPendingCupMatch,
} from '@/simulation/cupAndNationalTeam';
import { CreatePlayerScreen } from '@/ui/screens/CreatePlayerScreen';
import {
  QuickMatchScreen,
  type CareerMatchFinishedPayload,
} from '@/ui/screens/QuickMatchScreen';
import { TrainingArenaScreen } from '@/ui/screens/TrainingArenaScreen';

function StarRow({ count, max = 10 }: { count: number; max?: number }) {
  return (
    <div className="flex items-center gap-1">
      {Array.from({ length: max }).map((_, i) => (
        <Star
          key={i}
          className={`h-4 w-4 sm:h-5 sm:w-5 ${
            i < count
              ? 'fill-[#ffd233] text-[#b45309]'
              : 'fill-[#475569]/40 text-[#334155]/60'
          }`}
        />
      ))}
    </div>
  );
}

type LeagueSubTab = 'tabela' | 'artilharia' | 'rodada';
type StoreSubTab = 'all' | StoreCategory;

export function App() {
  const {
    version,
    activeScreen,
    activeSlotId,
    career,
    saveSlots,
    ballStyle,
    setActiveScreen,
    setBallStyle,
    startNewCareer,
    resetCareer,
    saveToSlot,
    loadFromSlot,
    deleteSlot,
    exportCareerJson,
    importCareerJson,
    trainSkill,
    recoverEnergy,
    interactRelationship,
    buyStoreItem,
    equipBoots,
    answerDilemma,
    finishCareerMatch,
    finishCupMatch,
    finishNationalMatch,
    advanceNextSeason,
    hireAgentAction,
    scoutMarket,
    counterOffer,
    acceptOffer,
    rejectOffer,
  } = useGameStore();

  const [activeTab, setActiveTab] = useState<MenuTabId>('perfil');
  const [leagueSubTab, setLeagueSubTab] = useState<LeagueSubTab>('tabela');
  const [storeFilter, setStoreFilter] = useState<StoreSubTab>('all');
  const [feedbackMsg, setFeedbackMsg] = useState<string | null>(null);
  const [savesModalOpen, setSavesModalOpen] = useState(false);
  const [newspaperOpen, setNewspaperOpen] = useState(false);
  const [negotiatingOfferId, setNegotiatingOfferId] = useState<string | null>(null);

  const seasonClubs = useMemo(
    () => (career ? getSeasonClubs(career.season) : [...SERIES_D_CLUBS]),
    [career],
  );
  const standings = useMemo(
    () => (career ? computeStandings(career.season, seasonClubs) : []),
    [career, seasonClubs],
  );
  const topScorers = useMemo(
    () => (career ? computeTopScorers(career.season, seasonClubs, 12) : []),
    [career, seasonClubs],
  );

  const userClub = career
    ? getClubById(career.player.clubId, ALL_CLUBS) ?? seasonClubs[0]
    : SERIES_D_CLUBS[0];

  const nextFixture = career
    ? getClubFixtureForRound(
        career.season,
        career.player.clubId,
        career.season.currentRound,
      )
    : null;

  const userIsHomeInFixture =
    nextFixture !== null && career !== null
      ? nextFixture.homeClubId === career.player.clubId
      : true;

  const opponentClub =
    nextFixture && career
      ? getClubById(
          userIsHomeInFixture ? nextFixture.awayClubId : nextFixture.homeClubId,
          ALL_CLUBS,
        ) ?? seasonClubs[1]
      : SERIES_D_CLUBS[1];

  const careerMatchConfig = useMemo<MatchEngineConfig | undefined>(() => {
    if (!career || !nextFixture) return undefined;
    const effectiveSkills = getEffectiveMatchSkills(career.player);
    const tier = career.season.division;
    const homeBaseAi = buildPresetProfile(tier, userClub.tacticalStyle);
    return {
      homeClub: {
        name: userClub.name,
        shortName: userClub.shortName,
        badgeColor: userClub.primaryColor,
      },
      awayClub: {
        name: opponentClub.name,
        shortName: opponentClub.shortName,
        badgeColor: opponentClub.primaryColor,
      },
      homeKit: buildClubKitPalette(userClub, career.player.appearance),
      awayKit: buildClubKitPalette(opponentClub),
      homeAiProfile: {
        ...homeBaseAi,
        userPassPriorityBonus: computeTeammatePassBonus(
          career.player.relationships.teammates,
        ),
      },
      awayAiProfile: buildPresetProfile(tier, opponentClub.tacticalStyle),
      playerJerseyNumber: career.player.appearance.jerseyNumber,
      initialPlayerStamina: career.player.energy,
      playerSkills: {
        pace: effectiveSkills.pace,
        curve: effectiveSkills.curve,
        passing: effectiveSkills.passing,
        shooting: effectiveSkills.shooting,
        dribbling: effectiveSkills.dribbling,
      },
      ballStyle,
    };
  }, [career, nextFixture, userClub, opponentClub, ballStyle]);

  const arenaConfig = useMemo(() => {
    const effectiveSkills = career ? getEffectiveMatchSkills(career.player) : null;
    return {
      ballStyle,
      homeKit: career
        ? buildClubKitPalette(userClub, career.player.appearance)
        : undefined,
      playerJerseyNumber: career?.player.appearance.jerseyNumber,
      playerSkills: effectiveSkills
        ? {
            pace: effectiveSkills.pace,
            curve: effectiveSkills.curve,
            passing: effectiveSkills.passing,
            shooting: effectiveSkills.shooting,
            dribbling: effectiveSkills.dribbling,
          }
        : undefined,
    };
  }, [ballStyle, career, userClub]);

  if (activeScreen === 'sprint1_arena') {
    return (
      <TrainingArenaScreen
        onExit={() => setActiveScreen(career ? 'home' : 'create_player')}
        config={arenaConfig}
      />
    );
  }

  if (activeScreen === 'sprint2_match') {
    return (
      <QuickMatchScreen
        onExit={() => setActiveScreen(career ? 'home' : 'create_player')}
        matchConfig={{ ballStyle }}
      />
    );
  }

  if (activeScreen === 'career_match' && career && nextFixture) {
    const handleComplete = (payload: CareerMatchFinishedPayload) => {
      // Na MatchEngine o usuário sempre joga atacando para o Norte (homeScore = clube do usuário)
      const homeGoals = userIsHomeInFixture ? payload.homeScore : payload.awayScore;
      const awayGoals = userIsHomeInFixture ? payload.awayScore : payload.homeScore;
      finishCareerMatch({
        fixtureId: nextFixture.id,
        homeGoals,
        awayGoals,
        userGoals: payload.userGoals,
        userAssists: payload.userAssists,
        userRating: payload.userRating,
      });
      setFeedbackMsg(null);
      setActiveTab('perfil');
      setNewspaperOpen(true);
    };

    return (
      <QuickMatchScreen
        onExit={() => setActiveScreen('home')}
        matchConfig={careerMatchConfig}
        careerMode
        onCompleteCareerMatch={handleComplete}
      />
    );
  }

  // Partida oficial da Copa Nacional (Sprint 5.3)
  if (activeScreen === 'cup_match' && career) {
    const cupMatch = getUserPendingCupMatch(
      career.cup,
      career.player.clubId,
      career.season.currentRound,
      career.season.finished,
    );
    if (cupMatch) {
      const userIsHomeCup = cupMatch.homeClubId === career.player.clubId;
      const cupOppId = userIsHomeCup ? cupMatch.awayClubId : cupMatch.homeClubId;
      const cupOpp = getClubById(cupOppId, ALL_CLUBS) ?? ALL_CLUBS[1];
      const oppDiv = getClubDivision(cupOpp.id);
      const effectiveSkills = getEffectiveMatchSkills(career.player);
      const cupMatchConfig: MatchEngineConfig = {
        homeClub: {
          name: userClub.name,
          shortName: userClub.shortName,
          badgeColor: userClub.primaryColor,
        },
        awayClub: {
          name: cupOpp.name,
          shortName: cupOpp.shortName,
          badgeColor: cupOpp.primaryColor,
        },
        homeKit: buildClubKitPalette(userClub, career.player.appearance),
        awayKit: buildClubKitPalette(cupOpp),
        homeAiProfile: {
          ...buildPresetProfile(career.season.division, userClub.tacticalStyle),
          userPassPriorityBonus: computeTeammatePassBonus(
            career.player.relationships?.teammates ?? 58,
          ),
        },
        awayAiProfile: buildPresetProfile(oppDiv, cupOpp.tacticalStyle),
        initialPlayerStamina: Math.max(45, career.player.energy),
        playerJerseyNumber: career.player.appearance.jerseyNumber,
        playerSkills: {
          pace: effectiveSkills.pace,
          curve: effectiveSkills.curve,
          passing: effectiveSkills.passing,
          shooting: effectiveSkills.shooting,
          dribbling: effectiveSkills.dribbling,
        },
        ballStyle,
      };

      return (
        <QuickMatchScreen
          onExit={() => setActiveScreen('home')}
          matchConfig={cupMatchConfig}
          careerMode
          onCompleteCareerMatch={(payload) => {
            const homeGoals = userIsHomeCup ? payload.homeScore : payload.awayScore;
            const awayGoals = userIsHomeCup ? payload.awayScore : payload.homeScore;
            const msg = finishCupMatch({
              fixtureId: cupMatch.id,
              homeGoals,
              awayGoals,
              userGoals: payload.userGoals,
              userAssists: payload.userAssists,
              userRating: payload.userRating,
            });
            setFeedbackMsg(msg);
            setActiveTab('copa');
          }}
        />
      );
    }
  }

  // Partida oficial pela Seleção Brasileira (Sprint 5.3)
  if (activeScreen === 'national_match' && career && career.nationalTeam?.pendingCallUp) {
    const callUp = career.nationalTeam.pendingCallUp;
    const effectiveSkills = getEffectiveMatchSkills(career.player);
    const tier = callUp.squadLevel === 'principal' ? 'A' : 'C';
    const natConfig: MatchEngineConfig = {
      homeClub: {
        name:
          callUp.squadLevel === 'principal'
            ? BRAZIL_NATIONAL_TEAM.name
            : 'Brasil Sub-20',
        shortName: BRAZIL_NATIONAL_TEAM.shortName,
        badgeColor: BRAZIL_NATIONAL_TEAM.primaryColor,
      },
      awayClub: {
        name: callUp.opponent.name,
        shortName: callUp.opponent.shortName,
        badgeColor: callUp.opponent.primaryColor,
      },
      homeKit: buildClubKitPalette(
        {
          id: BRAZIL_NATIONAL_TEAM.id,
          primaryColor: BRAZIL_NATIONAL_TEAM.primaryColor,
          secondaryColor: BRAZIL_NATIONAL_TEAM.secondaryColor,
          shortsColor: BRAZIL_NATIONAL_TEAM.shortsColor,
          socksColor: BRAZIL_NATIONAL_TEAM.socksColor,
        },
        career.player.appearance,
      ),
      awayKit: buildClubKitPalette({
        id: callUp.opponent.id,
        primaryColor: callUp.opponent.primaryColor,
        secondaryColor: callUp.opponent.secondaryColor,
        shortsColor: callUp.opponent.shortsColor,
        socksColor: callUp.opponent.socksColor,
      }),
      homeAiProfile: {
        ...buildPresetProfile(tier, BRAZIL_NATIONAL_TEAM.tacticalStyle),
        userPassPriorityBonus: 0.25,
      },
      awayAiProfile: buildPresetProfile(tier, callUp.opponent.tacticalStyle),
      initialPlayerStamina: Math.max(55, career.player.energy),
      playerJerseyNumber: career.player.appearance.jerseyNumber,
      playerSkills: {
        pace: effectiveSkills.pace,
        curve: effectiveSkills.curve,
        passing: effectiveSkills.passing,
        shooting: effectiveSkills.shooting,
        dribbling: effectiveSkills.dribbling,
      },
      ballStyle,
    };

    return (
      <QuickMatchScreen
        onExit={() => setActiveScreen('home')}
        matchConfig={natConfig}
        careerMode
        onCompleteCareerMatch={(payload) => {
          const msg = finishNationalMatch({
            fixtureId: callUp.id,
            homeGoals: payload.homeScore,
            awayGoals: payload.awayScore,
            userGoals: payload.userGoals,
            userAssists: payload.userAssists,
            userRating: payload.userRating,
          });
          setFeedbackMsg(msg);
          setActiveTab('copa');
        }}
      />
    );
  }

  if (!career || activeScreen === 'create_player') {
    return (
      <>
        <CreatePlayerScreen
          version={version}
          onCreate={(input) => {
            startNewCareer(input);
            setFeedbackMsg(null);
            setActiveTab('perfil');
          }}
          onQuickMatch={() => setActiveScreen('sprint2_match')}
          onArena={() => setActiveScreen('sprint1_arena')}
          onOpenSaves={() => setSavesModalOpen(true)}
        />
        {savesModalOpen && (
          <SaveManagerModal
            activeSlotId={activeSlotId}
            hasActiveCareer={Boolean(career)}
            slots={saveSlots}
            onSaveSlot={saveToSlot}
            onLoadSlot={loadFromSlot}
            onDeleteSlot={deleteSlot}
            onExportJson={exportCareerJson}
            onImportJson={importCareerJson}
            onClose={() => setSavesModalOpen(false)}
          />
        )}
      </>
    );
  }

  const { player, season } = career;
  const userStandingIdx = standings.findIndex((r) => r.clubId === player.clubId);
  const userRank = userStandingIdx >= 0 ? userStandingIdx + 1 : 1;
  const overall = computeOverall(player.skills);
  const avgRating = computeAverageRating(player.seasonStats);
  const marketValue = computeMarketValue(player);
  const fameStars = Math.max(1, Math.min(10, Math.round(player.fame / 10)));

  const displayedRoundNum =
    season.currentRound > 1 && !season.finished
      ? season.currentRound - 1
      : season.currentRound;
  const displayedRoundFixtures = getRoundFixtures(season, displayedRoundNum);

  const handleTrain = (skill: SkillKey) => {
    const res = trainSkill(skill);
    if (res.trained) {
      setFeedbackMsg(`${SKILL_LABELS[skill]} evoluiu +${res.gain}!`);
    } else if (res.reason) {
      setFeedbackMsg(res.reason);
    }
  };

  const handleRecover = () => {
    const res = recoverEnergy();
    if (res.ok) {
      setFeedbackMsg(`Fisioterapia concluída: +${RECOVERY_ENERGY_GAIN}% energia!`);
    } else if (res.reason) {
      setFeedbackMsg(res.reason);
    }
  };

  const handleSocial = (key: RelationshipKey) => {
    const res = interactRelationship(key);
    if (res.ok) {
      setFeedbackMsg(
        `Relacionamento com ${RELATIONSHIP_META[key].label} subiu +${res.delta}!`,
      );
    } else if (res.reason) {
      setFeedbackMsg(res.reason);
    }
  };

  const handleBuyItem = (itemId: string) => {
    const item = getStoreItemById(itemId);
    const res = buyStoreItem(itemId);
    if (res.ok && item) {
      setFeedbackMsg(
        item.category === 'boots'
          ? `${item.name} comprada e equipada!`
          : `${item.name} adquirida!`,
      );
    } else if (res.reason) {
      setFeedbackMsg(res.reason);
    }
  };

  const handleEquipBoots = (bootsId: string) => {
    const item = getStoreItemById(bootsId);
    const res = equipBoots(bootsId);
    if (res.ok && item) {
      setFeedbackMsg(`${item.name} equipada!`);
    } else if (res.reason) {
      setFeedbackMsg(res.reason);
    }
  };

  const squadStatus = getSquadStatus(player.relationships.coach);
  const sponsorPerMatch = computeSponsorMatchBonus(player.relationships.sponsor);
  const equippedBoots = player.equippedBootsId
    ? getStoreItemById(player.equippedBootsId)
    : undefined;
  const activeDilemma = career.activeDilemmaId
    ? getDilemmaById(career.activeDilemmaId)
    : undefined;
  const latestNewspaper = generatePostRoundNewspaper(career, seasonClubs);
  const divisionMeta = DIVISION_META[season.division];
  const seasonOutcome = season.finished
    ? computeSeasonOutcome(season, player.clubId, seasonClubs)
    : null;

  const handleAnswerDilemma = (choiceId: string) => {
    const res = answerDilemma(choiceId);
    if (res.ok && res.outcomeText) {
      setFeedbackMsg(res.outcomeText);
    } else if (res.reason) {
      setFeedbackMsg(res.reason);
    }
  };

  const handlePrimaryPlay = () => {
    if (season.finished) {
      advanceNextSeason();
      setFeedbackMsg(null);
      return;
    }
    setActiveScreen('career_match');
  };

  const activeOffers = (career.transferOffers ?? []).filter(
    (o) => o.status === 'pending' || o.status === 'negotiating',
  );
  const pendingCupMatch = getUserPendingCupMatch(
    career.cup,
    player.clubId,
    season.currentRound,
    season.finished,
  );
  const pendingCallUp = career.nationalTeam?.pendingCallUp ?? null;
  const cupAlertsCount = (pendingCupMatch ? 1 : 0) + (pendingCallUp ? 1 : 0);
  const callUpEligibility = evaluateNationalCallUpEligibility({
    age: player.age,
    overall,
    fame: player.fame,
    avgRating,
    division: season.division,
  });
  const currentAgent = getAgentById(player.agentId ?? 'none');
  const windowOpen = isTransferWindowOpen(season.currentRound, season.finished);
  const negotiatingOffer =
    (career.transferOffers ?? []).find((o) => o.id === negotiatingOfferId) ?? null;

  const handleHireAgent = (agentId: AgentTierId) => {
    const res = hireAgentAction(agentId);
    if (res.ok) {
      const ag = getAgentById(agentId);
      setFeedbackMsg(`Empresário atualizado: ${ag.name} (${ag.agency})!`);
    } else if (res.reason) {
      setFeedbackMsg(res.reason);
    }
  };

  const handleScoutMarket = () => {
    const res = scoutMarket();
    if (res.ok) {
      setFeedbackMsg(
        `Seu agente trouxe ${res.count} proposta${res.count === 1 ? '' : 's'} de clubes!`,
      );
    } else if (res.reason) {
      setFeedbackMsg(res.reason);
    }
  };

  return (
    <StadiumFrame
      version={version}
      activeTab={activeTab}
      onSelectTab={(tab) => {
        setActiveTab(tab);
        setFeedbackMsg(null);
      }}
      onPlayAction={handlePrimaryPlay}
      playButtonLabel={
        season.finished
          ? `INICIAR ${season.seasonYear + 1} (${DIVISION_META[seasonOutcome?.nextDivision ?? season.division].shortName.toUpperCase()})`
          : `JOGAR RODADA ${season.currentRound}`
      }
      nextStepLabel={
        season.finished
          ? `Fim • ${userRank}º lugar`
          : `vs ${opponentClub.shortName} (${userIsHomeInFixture ? 'Casa' : 'Fora'})`
      }
      playerHeaderLabel={`${player.name} #${player.appearance.jerseyNumber} • ${player.position}`}
      bankLabel={formatBrl(player.money)}
      energyPct={player.energy}
      seasonLabel={`${season.seasonYear}`}
      roundLabel={
        season.finished
          ? 'Fim Temp.'
          : `Rod. ${season.currentRound}/${season.totalRounds}`
      }
      marketOffersCount={activeOffers.length}
      cupAlertsCount={cupAlertsCount}
    >
      {activeTab === 'perfil' && (
        <div className="flex flex-1 flex-col justify-between gap-3.5">
          <div className="nss-silver-bar flex items-center justify-between rounded-t px-4 py-2">
            <span className="text-base font-black tracking-wide text-[#1f2937]">
              Hub Semanal • Semana {career.week} • {POSITION_LABELS[player.position]} ({player.age} anos)
            </span>
            <div className="flex items-center gap-2">
              {player.trophies.length > 0 && (
                <span
                  title={player.trophies.join(' · ')}
                  className="rounded bg-[#3a2f0b] px-2.5 py-1 text-xs font-black text-[#fde047]"
                >
                  🏆 {player.trophies.length}
                </span>
              )}
              <span className="rounded bg-[#1e293b] px-3 py-1 text-xs font-black text-[#4ade80]">
                OVR {overall}
              </span>
            </div>
          </div>

          <div className="grid gap-3.5 lg:grid-cols-[1.35fr_1fr]">
            {/* Coluna esquerda: Clube, Posição, Média, Valor, Fama */}
            <div className="flex flex-col justify-between gap-2.5">
              <div className="grid grid-cols-2 overflow-hidden rounded border border-[#2b3038] shadow-sm">
                <div
                  className="px-4 py-2.5 text-center text-base font-black tracking-wide"
                  style={{
                    backgroundColor: userClub.primaryColor,
                    color: userClub.secondaryColor,
                  }}
                >
                  {userClub.name.toUpperCase()}
                </div>
                <div className="nss-dark-bar flex items-center justify-center px-4 py-2.5 text-center text-base font-bold text-white">
                  {userRank}º • {divisionMeta.name}
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2.5">
                <div className="flex overflow-hidden rounded border border-[#7c8796]">
                  <div className="nss-silver-bar flex-1 px-2.5 py-2 text-center text-xs font-extrabold text-[#334155]">
                    Média
                  </div>
                  <div className="nss-dark-bar flex-1 px-2.5 py-2 text-center text-sm font-black text-white">
                    {avgRating.toFixed(1)}
                  </div>
                </div>
                <div className="flex overflow-hidden rounded border border-[#7c8796]">
                  <div className="nss-silver-bar flex-1 px-2.5 py-2 text-center text-xs font-extrabold text-[#334155]">
                    Valor
                  </div>
                  <div className="nss-dark-bar flex-1 px-2.5 py-2 text-center text-sm font-black text-[#fef08a]">
                    {formatBrl(marketValue)}
                  </div>
                </div>
                <div className="flex overflow-hidden rounded border border-[#7c8796]">
                  <div className="nss-silver-bar flex-1 px-2.5 py-2 text-center text-xs font-extrabold text-[#334155]">
                    Salário
                  </div>
                  <div className="nss-dark-bar flex-1 px-2.5 py-2 text-center text-sm font-black text-[#4ade80]">
                    R${player.weeklyWage}
                  </div>
                </div>
              </div>

              <div className="flex items-center overflow-hidden rounded border border-[#7c8796]">
                <div className="nss-silver-bar w-24 px-3 py-2 text-center text-sm font-extrabold text-[#334155]">
                  Fama
                </div>
                <div className="nss-dark-bar flex flex-1 items-center justify-center px-3 py-2">
                  <StarRow count={fameStars} max={10} />
                </div>
                <div className="nss-dark-bar border-l border-white/15 px-3.5 py-2 text-xs font-extrabold text-slate-200">
                  {squadStatus} • {player.seasonStats.goals}G · {player.seasonStats.assists}A
                </div>
              </div>
            </div>

            {/* Coluna direita: Agenda do Próximo Jogo */}
            <div className="flex flex-col justify-between gap-2.5 rounded border border-[#7c8796] bg-[#e2e8f0]/92 p-3.5">
              {season.finished && seasonOutcome ? (
                <div className="space-y-2 text-center">
                  <p className="text-sm font-black text-[#15803d]">
                    TEMPORADA {season.seasonYear} ENCERRADA!
                  </p>
                  <p className="text-sm font-bold text-[#1e293b]">
                    Posição final: <strong>{seasonOutcome.rank}º lugar</strong>{' '}
                    {seasonOutcome.champion
                      ? `🏆 CAMPEÃO DA ${divisionMeta.shortName.toUpperCase()}!`
                      : seasonOutcome.promoted
                        ? `⬆ ACESSO À ${DIVISION_META[seasonOutcome.nextDivision].shortName.toUpperCase()}!`
                        : seasonOutcome.relegated
                          ? `⬇ REBAIXADO À ${DIVISION_META[seasonOutcome.nextDivision].shortName.toUpperCase()}`
                          : `• Permaneceu na ${divisionMeta.shortName}`}
                  </p>
                  <p className="text-xs font-semibold text-[#475569]">
                    {player.seasonStats.matchesPlayed} jogos • {player.seasonStats.goals} gols •{' '}
                    {player.seasonStats.assists} assist. • Nota {avgRating.toFixed(1)}
                  </p>
                </div>
              ) : (
                <>
                  <div className="flex items-center justify-between text-xs font-extrabold text-[#334155]">
                    <span>
                      PRÓXIMO JOGO • RODADA {season.currentRound}/{season.totalRounds}
                    </span>
                    <span className="rounded bg-[#1e293b] px-2 py-0.5 text-[11px] text-white">
                      {userIsHomeInFixture ? 'EM CASA' : 'FORA'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-3 rounded border border-[#94a3b8] bg-white px-3.5 py-2.5">
                    <span
                      className="rounded border border-black/25 px-3 py-1 text-sm font-black"
                      style={{
                        backgroundColor: userClub.primaryColor,
                        color: userClub.secondaryColor,
                      }}
                    >
                      {userClub.shortName}
                    </span>
                    <span className="text-sm font-black text-[#475569]">VS</span>
                    <div className="flex items-center gap-2 text-right">
                      <div className="leading-tight">
                        <p className="text-sm font-black text-[#0f172a]">
                          {opponentClub.name}
                        </p>
                        <p className="text-xs font-semibold text-[#475569]">
                          OVR {opponentClub.overall} • {opponentClub.city}/{opponentClub.state}
                        </p>
                      </div>
                      <span
                        className="rounded border border-black/25 px-3 py-1 text-sm font-black"
                        style={{
                          backgroundColor: opponentClub.primaryColor,
                          color: opponentClub.secondaryColor,
                        }}
                      >
                        {opponentClub.shortName}
                      </span>
                    </div>
                  </div>
                </>
              )}

              <div className="grid grid-cols-4 gap-2">
                <button
                  type="button"
                  onClick={() => setActiveScreen('sprint1_arena')}
                  className="nss-btn rounded px-2 py-1.5 text-center text-xs font-extrabold text-[#1f2937]"
                >
                  Arena
                </button>
                <button
                  type="button"
                  onClick={() => setActiveScreen('sprint2_match')}
                  className="nss-btn rounded px-2 py-1.5 text-center text-xs font-extrabold text-[#1f2937]"
                >
                  Amistoso
                </button>
                <button
                  type="button"
                  onClick={() => setSavesModalOpen(true)}
                  title="Gerenciar 3 slots de save e Exportar/Importar JSON"
                  className="nss-btn flex items-center justify-center gap-1 rounded px-2 py-1.5 text-xs font-extrabold text-[#1d4ed8]"
                >
                  <Save className="h-3.5 w-3.5" />
                  Saves
                </button>
                <button
                  type="button"
                  onClick={resetCareer}
                  title="Criar novo atleta"
                  className="nss-btn flex items-center justify-center gap-1 rounded px-2 py-1.5 text-xs font-extrabold text-[#991b1b]"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Nova
                </button>
              </div>
            </div>
          </div>

          {/* Alertas de Copa Nacional ou Convocação para a Seleção */}
          {(pendingCupMatch || pendingCallUp) && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded border border-[#eab308]/75 bg-[#2d2309]/92 px-4 py-2 text-xs sm:text-sm text-[#fef08a]">
              <div className="flex flex-wrap items-center gap-3 font-bold">
                {pendingCupMatch && (
                  <span>
                    🏆 Copa Nacional ({CUP_STAGE_LABELS[career.cup.currentStage]}) disponível!
                  </span>
                )}
                {pendingCallUp && (
                  <span>
                    🇧🇷 Convocado para a Seleção{' '}
                    {pendingCallUp.squadLevel === 'principal' ? 'Principal' : 'Sub-20'} vs{' '}
                    {pendingCallUp.opponent.name}!
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={() => setActiveTab('copa')}
                className="rounded border border-[#facc15] bg-[#facc15] px-3 py-1 text-xs font-black text-[#111827] hover:brightness-105"
              >
                Abrir Copa &amp; Seleção →
              </button>
            </div>
          )}

          {/* Resumo da última rodada jogada + botão da Gazeta da Bola */}
          {career.lastMatchSummary && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded border border-[#16a34a]/60 bg-[#14261c]/90 px-4 py-2 text-sm text-white">
              <span>
                <strong>Rodada {career.lastMatchSummary.round}:</strong>{' '}
                {getClubById(career.lastMatchSummary.homeClubId)?.shortName}{' '}
                <strong>
                  {career.lastMatchSummary.homeGoals} × {career.lastMatchSummary.awayGoals}
                </strong>{' '}
                {getClubById(career.lastMatchSummary.awayClubId)?.shortName} • Sua nota:{' '}
                <strong className="text-[#4ade80]">
                  {career.lastMatchSummary.userRating.toFixed(1)}
                </strong>
                {career.lastMatchSummary.userGoals > 0
                  ? ` (${career.lastMatchSummary.userGoals}G)`
                  : ''}
              </span>
              <div className="flex items-center gap-2.5">
                <span className="font-extrabold text-[#fef08a]">
                  +{formatBrl(
                    career.lastMatchSummary.wageEarned +
                      career.lastMatchSummary.bonusEarned +
                      (career.lastMatchSummary.sponsorBonus ?? 0),
                  )}
                </span>
                {latestNewspaper && (
                  <button
                    type="button"
                    onClick={() => setNewspaperOpen(true)}
                    className="flex items-center gap-1.5 rounded border border-[#facc15]/60 bg-[#facc15] px-3 py-1 text-xs font-black text-[#111827] hover:brightness-105"
                  >
                    <Newspaper className="h-3.5 w-3.5" />
                    Jornal
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Dilema Semanal (DNA NSS 5) */}
          {activeDilemma && (
            <div className="rounded border border-[#d97706]/70 bg-[#fffbeb]/95 p-4 shadow-sm">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-black text-[#92400e]">
                  ⚡ DILEMA DA SEMANA: {activeDilemma.title}
                </span>
                <span className="rounded bg-[#fef3c7] px-2 py-0.5 text-[11px] font-extrabold uppercase text-[#b45309]">
                  {activeDilemma.category}
                </span>
              </div>
              <p className="mt-1 text-xs sm:text-sm font-semibold text-[#1e293b]">
                {activeDilemma.prompt}
              </p>
              <div className="mt-2.5 grid gap-2.5 sm:grid-cols-2">
                {activeDilemma.choices.map((choice) => (
                  <button
                    key={choice.id}
                    type="button"
                    onClick={() => handleAnswerDilemma(choice.id)}
                    className="nss-btn rounded px-3.5 py-2.5 text-left transition"
                  >
                    <p className="text-sm font-black text-[#0f172a]">
                      {choice.label}
                    </p>
                    <p className="text-xs font-bold text-[#475569]">
                      {choice.summary}
                    </p>
                  </button>
                ))}
              </div>
            </div>
          )}

          {!activeDilemma && feedbackMsg && (
            <div className="rounded border border-[#16a34a]/50 bg-[#14261c]/90 px-4 py-2 text-center text-sm font-bold text-[#86efac]">
              {feedbackMsg}
            </div>
          )}

          {/* 4 Barras de Status Reais + Personalização da Bola */}
          <div className="grid gap-3 sm:grid-cols-2">
            {[
              { label: 'Felicidade', pct: player.happiness },
              { label: 'Habilidades (OVR)', pct: overall },
              { label: 'Energia Semanal', pct: player.energy },
              { label: 'Estilo de Vida', pct: player.lifestylePct },
            ].map((bar) => (
              <div key={bar.label} className="nss-silver-bar rounded p-2.5">
                <p className="mb-1.5 text-center text-xs sm:text-sm font-extrabold text-[#1f2937]">
                  {bar.label}
                </p>
                <div className="h-6 w-full overflow-hidden rounded-sm border border-[#475569] bg-[#5a6370]">
                  <div
                    className="nss-green-fill flex h-full items-center justify-center text-xs font-black text-[#082906]"
                    style={{ width: `${Math.max(4, Math.min(100, bar.pct))}%` }}
                  >
                    {bar.pct}%
                  </div>
                </div>
              </div>
            ))}
          </div>

          <div className="nss-silver-bar flex flex-wrap items-center justify-between gap-2 rounded px-4 py-2.5">
            <span className="text-xs sm:text-sm font-extrabold text-[#1f2937]">
              Personalizar Bola em Campo:
            </span>
            <div className="flex flex-wrap gap-2">
              {BALL_STYLES.map((style) => (
                <button
                  key={style.id}
                  type="button"
                  onClick={() => setBallStyle(style.id)}
                  className={`flex items-center gap-1.5 rounded border px-3 py-1 text-xs font-extrabold transition ${
                    ballStyle === style.id
                      ? 'border-[#15803d] bg-[#32f028]/35 text-[#082406]'
                      : 'border-[#94a3b8] bg-white/85 text-[#334155] hover:bg-white'
                  }`}
                >
                  <span
                    className="inline-block h-3.5 w-3.5 rounded-full border border-black/40"
                    style={{
                      background: `radial-gradient(circle at 30% 30%, ${style.baseLight}, ${style.baseDark})`,
                    }}
                  />
                  {style.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {activeTab === 'liga' && (
        <div className="flex min-h-0 flex-1 flex-col gap-3">
          <div className="nss-silver-bar flex flex-wrap items-center justify-between gap-2 rounded-t px-4 py-2">
            <span className="text-base font-black tracking-wide text-[#1f2937]">
              {divisionMeta.name} {season.seasonYear} • 16 Clubes{' '}
              {divisionMeta.hasPromotion && divisionMeta.hasRelegation
                ? '(G4 sobe · Z4 cai)'
                : divisionMeta.hasPromotion
                  ? '(G4 sobe)'
                  : '(1º Campeão · Z4 cai)'}
            </span>
            <div className="flex gap-1.5">
              {(
                [
                  ['tabela', 'Tabela'],
                  ['artilharia', 'Artilharia'],
                  ['rodada', `Rodada ${displayedRoundNum}`],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setLeagueSubTab(id)}
                  className={`nss-btn rounded px-3 py-1 text-xs font-extrabold ${
                    leagueSubTab === id
                      ? 'nss-btn-active text-[#0f2910]'
                      : 'text-[#334155]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {leagueSubTab === 'tabela' && (
            <div className="flex min-h-0 flex-1 flex-col overflow-y-auto rounded border border-[#64748b] bg-white/95 shadow">
              <div className="nss-dark-bar sticky top-0 grid grid-cols-[44px_1fr_46px_46px_46px_46px_54px_58px] px-4 py-2 text-xs font-extrabold text-white">
                <span>#</span>
                <span>Clube</span>
                <span className="text-center">J</span>
                <span className="text-center">V</span>
                <span className="text-center">E</span>
                <span className="text-center">D</span>
                <span className="text-center">SG</span>
                <span className="text-right">Pts</span>
              </div>
              <div className="flex flex-1 flex-col divide-y divide-[#cbd5e1]">
                {standings.map((row, idx) => {
                  const isUserClub = row.clubId === player.clubId;
                  const isG4 = idx < 4 && (divisionMeta.hasPromotion || idx === 0);
                  const isZ4 = divisionMeta.hasRelegation && idx >= standings.length - 4;
                  return (
                    <div
                      key={row.clubId}
                      className={`grid flex-1 grid-cols-[44px_1fr_46px_46px_46px_46px_54px_58px] items-center px-4 py-1.5 text-sm font-bold ${
                        isUserClub
                          ? 'bg-[#32f028]/35 text-[#082406]'
                          : isZ4
                            ? 'bg-[#fee2e2]/80 text-[#7f1d1d]'
                            : idx % 2 === 0
                              ? 'bg-white text-[#1f2937]'
                              : 'bg-[#eef2f6] text-[#1f2937]'
                      }`}
                    >
                      <span
                        className={`font-black ${
                          isG4
                            ? 'text-[#15803d]'
                            : isZ4
                              ? 'text-[#b91c1c]'
                              : 'text-[#475569]'
                        }`}
                      >
                        {idx + 1}º
                      </span>
                      <div className="flex min-w-0 items-center gap-2.5">
                        <span
                          className="inline-flex h-6 w-10 shrink-0 items-center justify-center rounded border border-black/25 text-[10px] font-black"
                          style={{
                            backgroundColor: row.primaryColor,
                            color: row.secondaryColor,
                          }}
                        >
                          {row.shortName}
                        </span>
                        <span className="truncate">{row.clubName}</span>
                      </div>
                      <span className="text-center tabular-nums">{row.played}</span>
                      <span className="text-center tabular-nums">{row.wins}</span>
                      <span className="text-center tabular-nums">{row.draws}</span>
                      <span className="text-center tabular-nums">{row.losses}</span>
                      <span className="text-center tabular-nums">
                        {row.goalDiff > 0 ? `+${row.goalDiff}` : row.goalDiff}
                      </span>
                      <span className="text-right font-black tabular-nums text-[#0f172a]">
                        {row.points}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {leagueSubTab === 'artilharia' && (
            <div className="flex min-h-0 flex-1 flex-col overflow-y-auto rounded border border-[#64748b] bg-white/95 shadow">
              <div className="nss-dark-bar sticky top-0 grid grid-cols-[48px_1fr_84px_72px] px-4 py-2 text-xs font-extrabold text-white">
                <span>#</span>
                <span>Jogador</span>
                <span className="text-center">Clube</span>
                <span className="text-right">Gols</span>
              </div>
              {topScorers.length === 0 ? (
                <div className="flex flex-1 items-center justify-center p-6 text-center text-sm font-semibold text-[#475569]">
                  Nenhum gol marcado ainda. Jogue a Rodada 1 para inaugurar a artilharia!
                </div>
              ) : (
                topScorers.map((scorer, idx) => (
                  <div
                    key={`${scorer.clubId}-${scorer.playerName}-${idx}`}
                    className={`grid grid-cols-[48px_1fr_84px_72px] items-center border-t border-[#cbd5e1] px-4 py-2 text-sm font-bold ${
                      scorer.isUser
                        ? 'bg-[#32f028]/35 text-[#082406]'
                        : idx % 2 === 0
                          ? 'bg-white text-[#1f2937]'
                          : 'bg-[#eef2f6] text-[#1f2937]'
                    }`}
                  >
                    <span className="font-black">{idx + 1}º</span>
                    <span>
                      {scorer.playerName} {scorer.isUser ? '★' : ''}
                    </span>
                    <span className="text-center font-extrabold text-[#475569]">
                      {scorer.clubShortName}
                    </span>
                    <span className="text-right font-black text-[#15803d]">
                      {scorer.goals}
                    </span>
                  </div>
                ))
              )}
            </div>
          )}

          {leagueSubTab === 'rodada' && (
            <div className="grid flex-1 auto-rows-fr grid-cols-1 gap-2.5 overflow-y-auto rounded border border-[#64748b] bg-[#e2e8f0]/92 p-3.5 lg:grid-cols-2">
              {displayedRoundFixtures.map((f) => {
                const h = getClubById(f.homeClubId);
                const a = getClubById(f.awayClubId);
                const isUserMatch =
                  f.homeClubId === player.clubId || f.awayClubId === player.clubId;
                return (
                  <div
                    key={f.id}
                    className={`grid grid-cols-[1fr_88px_1fr] items-center rounded border px-4 py-3 text-sm font-bold ${
                      isUserMatch
                        ? 'border-[#15803d] bg-[#32f028]/30 text-[#082406]'
                        : 'border-[#cbd5e1] bg-white text-[#1f2937]'
                    }`}
                  >
                    <span className="truncate text-right">{h?.name ?? f.homeClubId}</span>
                    <span className="text-center font-black tabular-nums">
                      {f.played ? `${f.homeGoals} × ${f.awayGoals}` : 'vs'}
                    </span>
                    <span className="truncate text-left">{a?.name ?? f.awayClubId}</span>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {activeTab === 'copa' && (
        <div className="flex min-h-0 flex-1 flex-col gap-3">
          <div className="nss-silver-bar flex flex-wrap items-center justify-between gap-2 rounded-t px-4 py-2">
            <span className="text-base font-black tracking-wide text-[#1f2937]">
              Copa Nacional {career.cup.seasonYear} &amp; Seleção Brasileira
            </span>
            <div className="flex items-center gap-2 text-xs font-extrabold">
              <span className="rounded bg-[#1e293b] px-2.5 py-1 text-[#fde047]">
                Copa: {career.cup.finished ? 'Encerrada' : CUP_STAGE_LABELS[career.cup.currentStage]}
              </span>
              <span className="rounded bg-[#14532d] px-2.5 py-1 text-[#86efac]">
                Seleção: {career.nationalTeam.caps} jogos · {career.nationalTeam.goals}G
              </span>
            </div>
          </div>

          {feedbackMsg && (
            <div className="rounded border border-[#16a34a]/50 bg-[#14261c]/90 px-4 py-2 text-center text-sm font-bold text-[#86efac]">
              {feedbackMsg}
            </div>
          )}

          <div className="grid min-h-0 flex-1 gap-3.5 lg:grid-cols-[1.25fr_1fr]">
            {/* Coluna Esquerda: Copa Nacional (Mata-Mata 16 clubes) */}
            <div className="flex min-h-0 flex-col gap-3 rounded border border-[#8a94a2] bg-[#e2e8f0]/92 p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-sm font-black text-[#0f172a]">
                    Copa Nacional • Mata-Mata (16 Clubes das Séries A–D)
                  </p>
                  <p className="text-xs font-semibold text-[#475569]">
                    {career.cup.finished
                      ? `Campeão: ${getClubById(career.cup.championClubId ?? '', ALL_CLUBS)?.name ?? '—'}`
                      : career.cup.userEliminated
                        ? 'Seu clube foi eliminado nesta edição — a chave segue até a final.'
                        : pendingCupMatch
                          ? `Confronto liberado! Prêmio da fase: ${formatBrl(CUP_STAGE_PRIZE[career.cup.currentStage])}`
                          : `Próxima fase (${CUP_STAGE_LABELS[career.cup.currentStage]}) libera na Rodada ${CUP_STAGE_UNLOCK_ROUND[career.cup.currentStage]} da liga.`}
                  </p>
                </div>

                {pendingCupMatch && (
                  <button
                    type="button"
                    onClick={() => setActiveScreen('cup_match')}
                    className="nss-btn nss-btn-active rounded px-4 py-2 text-xs sm:text-sm font-black text-[#0f2910]"
                  >
                    JOGAR COPA ({CUP_STAGE_LABELS[career.cup.currentStage].toUpperCase()}) →
                  </button>
                )}
              </div>

              <div className="flex-1 space-y-3 overflow-y-auto pr-1">
                {CUP_STAGE_ORDER.map((stageId) => {
                  const stageMatches = career.cup.matches.filter(
                    (m) => m.stage === stageId,
                  );
                  if (stageMatches.length === 0) return null;
                  return (
                    <div key={stageId} className="space-y-1.5">
                      <div className="flex items-center justify-between text-xs font-black text-[#334155]">
                        <span>{CUP_STAGE_LABELS[stageId]}</span>
                        <span className="text-[11px] font-bold text-[#64748b]">
                          Libera Rod. {CUP_STAGE_UNLOCK_ROUND[stageId]} · Prêmio {formatBrl(CUP_STAGE_PRIZE[stageId])}
                        </span>
                      </div>
                      <div className="grid gap-1.5 sm:grid-cols-2">
                        {stageMatches.map((m) => {
                          const h = getClubById(m.homeClubId, ALL_CLUBS);
                          const a = getClubById(m.awayClubId, ALL_CLUBS);
                          const isUserMatch =
                            m.homeClubId === player.clubId || m.awayClubId === player.clubId;
                          return (
                            <div
                              key={m.id}
                              className={`flex items-center justify-between gap-2 rounded border px-3 py-2 text-xs font-bold ${
                                isUserMatch
                                  ? 'border-[#15803d] bg-[#32f028]/25 text-[#082406]'
                                  : 'border-[#cbd5e1] bg-white text-[#1f2937]'
                              }`}
                            >
                              <span
                                className={`flex-1 truncate text-right ${
                                  m.winnerClubId === m.homeClubId ? 'font-black text-[#15803d]' : ''
                                }`}
                              >
                                {h?.shortName ?? m.homeClubId}
                              </span>
                              <span className="shrink-0 rounded bg-[#1e293b] px-2 py-0.5 text-[11px] font-black text-white tabular-nums">
                                {m.played
                                  ? `${m.homeGoals}×${m.awayGoals}${m.penalties ? ` (${m.penalties.home}-${m.penalties.away})` : ''}`
                                  : 'vs'}
                              </span>
                              <span
                                className={`flex-1 truncate text-left ${
                                  m.winnerClubId === m.awayClubId ? 'font-black text-[#15803d]' : ''
                                }`}
                              >
                                {a?.shortName ?? m.awayClubId}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Coluna Direita: Seleção Brasileira */}
            <div className="flex min-h-0 flex-col justify-between gap-3 rounded border border-[#8a94a2] bg-[#e2e8f0]/92 p-3.5">
              <div className="space-y-3">
                <div className="flex items-center justify-between rounded border border-[#ca8a04] bg-[#fef08a]/90 px-4 py-3">
                  <div>
                    <p className="text-base font-black text-[#14532d]">
                      🇧🇷 {BRAZIL_NATIONAL_TEAM.name}
                    </p>
                    <p className="text-xs font-bold text-[#3f6212]">
                      Datas FIFA nas Rodadas 10 e 22 da temporada
                    </p>
                  </div>
                  <span className="rounded bg-[#15803d] px-3 py-1 text-xs font-black text-[#fef08a]">
                    {callUpEligibility === 'principal'
                      ? 'ELEGÍVEL PRINCIPAL'
                      : callUpEligibility === 'sub20'
                        ? 'ELEGÍVEL SUB-20'
                        : 'EM OBSERVAÇÃO'}
                  </span>
                </div>

                {/* Estatísticas pela Seleção */}
                <div className="grid grid-cols-4 gap-2 text-center">
                  <div className="rounded border border-[#cbd5e1] bg-white p-2.5">
                    <p className="text-[11px] font-bold text-[#64748b]">Jogos</p>
                    <p className="text-lg font-black text-[#0f172a] tabular-nums">
                      {career.nationalTeam.caps}
                    </p>
                  </div>
                  <div className="rounded border border-[#cbd5e1] bg-white p-2.5">
                    <p className="text-[11px] font-bold text-[#64748b]">Gols</p>
                    <p className="text-lg font-black text-[#15803d] tabular-nums">
                      {career.nationalTeam.goals}
                    </p>
                  </div>
                  <div className="rounded border border-[#cbd5e1] bg-white p-2.5">
                    <p className="text-[11px] font-bold text-[#64748b]">Assist.</p>
                    <p className="text-lg font-black text-[#1d4ed8] tabular-nums">
                      {career.nationalTeam.assists}
                    </p>
                  </div>
                  <div className="rounded border border-[#cbd5e1] bg-white p-2.5">
                    <p className="text-[11px] font-bold text-[#64748b]">Vitórias</p>
                    <p className="text-lg font-black text-[#b45309] tabular-nums">
                      {career.nationalTeam.wins}
                    </p>
                  </div>
                </div>

                {/* Card de Convocação Ativa ou Requisitos */}
                {pendingCallUp ? (
                  <div className="space-y-3 rounded border-2 border-[#16a34a] bg-white p-4 shadow-sm">
                    <div className="flex items-center justify-between">
                      <span className="rounded bg-[#14532d] px-2.5 py-0.5 text-xs font-black text-[#fef08a]">
                        CONVOCAÇÃO OFICIAL •{' '}
                        {pendingCallUp.squadLevel === 'principal' ? 'PRINCIPAL' : 'SUB-20'}
                      </span>
                      <span className="text-xs font-bold text-[#475569]">
                        {pendingCallUp.competitionLabel}
                      </span>
                    </div>
                    <div className="flex items-center justify-between rounded border border-[#cbd5e1] bg-[#f8fafc] px-4 py-3">
                      <span className="rounded bg-[#facc15] px-3 py-1 text-sm font-black text-[#14532d]">
                        BRA
                      </span>
                      <span className="text-sm font-black text-[#475569]">VS</span>
                      <div className="text-right">
                        <p className="text-sm font-black text-[#0f172a]">
                          {pendingCallUp.opponent.name}
                        </p>
                        <p className="text-xs font-semibold text-[#64748b]">
                          OVR {pendingCallUp.opponent.overall}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setActiveScreen('national_match')}
                      className="nss-btn nss-btn-active w-full rounded py-2.5 text-sm font-black text-[#0f2910]"
                    >
                      VESTIR A AMARELINHA E JOGAR →
                    </button>
                  </div>
                ) : (
                  <div className="space-y-2 rounded border border-[#cbd5e1] bg-white/90 p-4 text-xs font-semibold text-[#334155]">
                    <p className="text-sm font-black text-[#0f172a]">
                      Critérios da Comissão Técnica
                    </p>
                    <p>
                      • <strong>Seleção Sub-20 (até 20 anos):</strong> OVR 52+ ou (Fama 22+ e Média 6.8+).
                    </p>
                    <p>
                      • <strong>Seleção Principal:</strong> OVR 68+, Fama 55+ ou jogar na Série A com Média 7.0+.
                    </p>
                    <p className="text-[#475569]">
                      Seu status atual: <strong>OVR {overall}</strong> • <strong>Fama {player.fame}</strong> •{' '}
                      <strong>Média {avgRating.toFixed(1)}</strong> ({player.age} anos).
                    </p>
                  </div>
                )}
              </div>

              <div className="rounded border border-[#cbd5e1] bg-white/80 px-3.5 py-2 text-xs font-bold text-[#475569]">
                Desempenho na Copa {career.cup.seasonYear}:{' '}
                <strong className="text-[#0f172a]">
                  {career.cup.userMatches} jogos · {career.cup.userGoals}G · {career.cup.userAssists}A
                </strong>
              </div>
            </div>
          </div>
        </div>
      )}

      {activeTab === 'habilidades' && (
        <div className="flex flex-1 flex-col gap-3">
          <div className="nss-silver-bar flex flex-wrap items-center justify-between gap-2 rounded-t px-4 py-2">
            <span className="text-base font-black tracking-wide text-[#1f2937]">
              Treino Semanal ({career.trainedThisWeek}/{MAX_TRAININGS_PER_WEEK} feitos)
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleRecover}
                className="nss-btn rounded px-3 py-1 text-xs font-extrabold text-[#15803d]"
              >
                Fisioterapia (+{RECOVERY_ENERGY_GAIN}% En · {formatBrl(RECOVERY_COST)})
              </button>
              <button
                type="button"
                onClick={() => setActiveScreen('sprint1_arena')}
                className="nss-btn rounded px-3 py-1 text-xs font-extrabold text-[#334155]"
              >
                Praticar na Arena
              </button>
            </div>
          </div>

          {feedbackMsg && (
            <div className="rounded border border-[#16a34a]/50 bg-[#14261c]/90 px-4 py-2 text-center text-sm font-bold text-[#86efac]">
              {feedbackMsg}
            </div>
          )}

          <div className="grid flex-1 auto-rows-fr gap-2.5 rounded border border-[#8a94a2] bg-[#e2e8f0]/92 p-3.5">
            {SKILL_ORDER.map((skillKey) => {
              const val = player.skills[skillKey];
              const stars = Math.max(1, Math.min(10, Math.round(val / 10)));
              const spec = getTrainingSpec(val);
              const disabled =
                career.trainedThisWeek >= MAX_TRAININGS_PER_WEEK ||
                player.energy < spec.energyCost ||
                val >= 99;
              return (
                <div
                  key={skillKey}
                  className="grid grid-cols-[150px_1fr_56px_148px] items-center gap-3 sm:grid-cols-[180px_1fr_64px_164px]"
                >
                  <div className="nss-silver-bar flex h-full items-center rounded px-3 py-2 text-sm font-extrabold text-[#1f2937]">
                    {SKILL_LABELS[skillKey]}
                  </div>
                  <div className="nss-dark-bar flex h-full items-center justify-center rounded px-3 py-2">
                    <StarRow count={stars} max={10} />
                  </div>
                  <div className="nss-dark-bar flex h-full items-center justify-center rounded py-2 text-center text-sm font-black text-white tabular-nums">
                    {val}
                  </div>
                  <button
                    type="button"
                    disabled={disabled}
                    onClick={() => handleTrain(skillKey)}
                    className={`flex h-full items-center justify-center rounded py-2 text-center text-xs sm:text-sm font-extrabold ${
                      disabled
                        ? 'cursor-not-allowed border border-[#94a3b8] bg-[#cbd5e1] text-[#64748b]'
                        : 'nss-btn text-[#15803d]'
                    }`}
                  >
                    +{spec.gain} ({spec.energyCost}% En)
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}
      {activeTab === 'relacoes' && (
        <div className="flex flex-1 flex-col gap-3">
          <div className="nss-silver-bar flex flex-wrap items-center justify-between gap-2 rounded-t px-4 py-2">
            <span className="text-base font-black tracking-wide text-[#1f2937]">
              Relacionamentos ({career.socialActionsThisWeek}/{MAX_SOCIAL_ACTIONS_PER_WEEK} ações na semana)
            </span>
            <div className="flex items-center gap-2 text-xs font-extrabold text-[#1f2937]">
              <span className="rounded bg-[#1e293b] px-2.5 py-1 text-[#4ade80]">
                Elenco: {squadStatus}
              </span>
              <span className="rounded bg-[#1e293b] px-2.5 py-1 text-[#fef08a]">
                Patrocínio: +{formatBrl(sponsorPerMatch)}/jogo
              </span>
            </div>
          </div>

          {feedbackMsg && (
            <div className="rounded border border-[#16a34a]/50 bg-[#14261c]/90 px-4 py-2 text-center text-sm font-bold text-[#86efac]">
              {feedbackMsg}
            </div>
          )}

          <div className="grid flex-1 auto-rows-fr gap-2.5 rounded border border-[#8a94a2] bg-[#e2e8f0]/92 p-3.5">
            {RELATIONSHIP_ORDER.map((key) => {
              const meta = RELATIONSHIP_META[key];
              const val = player.relationships[key];
              const disabled =
                career.socialActionsThisWeek >= MAX_SOCIAL_ACTIONS_PER_WEEK ||
                player.money < meta.actionCost ||
                player.energy < meta.actionEnergy ||
                val >= 100;
              return (
                <div
                  key={key}
                  className="grid grid-cols-[1fr_168px] items-center gap-4 rounded border border-[#cbd5e1] bg-white/92 px-4 py-3 sm:grid-cols-[1fr_200px]"
                >
                  <div className="min-w-0">
                    <div className="flex items-center justify-between text-sm font-extrabold text-[#0f172a]">
                      <span>{meta.label}</span>
                      <span className="tabular-nums text-[#15803d]">{val}%</span>
                    </div>
                    <div className="my-1.5 h-3.5 w-full overflow-hidden rounded-sm border border-[#475569] bg-[#334155]">
                      <div
                        className="nss-green-fill h-full transition-all"
                        style={{ width: `${val}%` }}
                      />
                    </div>
                    <p className="truncate text-xs font-semibold text-[#475569]">
                      {meta.effectDesc}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={disabled}
                    onClick={() => handleSocial(key)}
                    className={`rounded px-3 py-2.5 text-center text-xs sm:text-sm font-extrabold leading-tight ${
                      disabled
                        ? 'cursor-not-allowed border border-[#94a3b8] bg-[#cbd5e1] text-[#64748b]'
                        : 'nss-btn text-[#15803d]'
                    }`}
                  >
                    <div>{meta.actionLabel}</div>
                    <div className="mt-0.5 text-[11px] font-bold opacity-85">
                      +{meta.actionGain}% ·{' '}
                      {meta.actionCost > 0 ? formatBrl(meta.actionCost) : 'Grátis'}
                      {meta.actionEnergy > 0 ? ` · ${meta.actionEnergy}% En` : ''}
                    </div>
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {activeTab === 'loja' && (
        <div className="flex min-h-0 flex-1 flex-col gap-3">
          <div className="nss-silver-bar flex flex-wrap items-center justify-between gap-2 rounded-t px-4 py-2">
            <span className="text-base font-black tracking-wide text-[#1f2937]">
              Loja • Equipamentos &amp; Estilo de Vida
            </span>
            <div className="flex items-center gap-1.5">
              {(
                [
                  ['all', 'Tudo'],
                  ['boots', 'Chuteiras'],
                  ['recovery', 'Energia'],
                  ['lifestyle', 'Estilo'],
                ] as const
              ).map(([cat, label]) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setStoreFilter(cat)}
                  className={`nss-btn rounded px-3 py-1 text-xs font-extrabold ${
                    storeFilter === cat
                      ? 'nss-btn-active text-[#0f2910]'
                      : 'text-[#334155]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {equippedBoots && (
            <div className="rounded border border-[#eab308]/60 bg-[#2b2207]/90 px-4 py-2 text-center text-xs sm:text-sm font-bold text-[#fde047]">
              Chuteira equipada em campo: <strong>{equippedBoots.name}</strong> ({equippedBoots.description})
            </div>
          )}

          {feedbackMsg && (
            <div className="rounded border border-[#16a34a]/50 bg-[#14261c]/90 px-4 py-2 text-center text-sm font-bold text-[#86efac]">
              {feedbackMsg}
            </div>
          )}

          <div className="grid flex-1 auto-rows-fr grid-cols-1 gap-3 overflow-y-auto rounded border border-[#8a94a2] bg-[#e2e8f0]/92 p-3.5 lg:grid-cols-2">
            {STORE_ITEMS.filter(
              (item) => storeFilter === 'all' || item.category === storeFilter,
            ).map((item) => {
              const owned = !item.consumable && player.inventory.includes(item.id);
              const isEquipped = player.equippedBootsId === item.id;
              const canAfford = player.money >= item.price;

              return (
                <div
                  key={item.id}
                  className="flex items-center justify-between gap-3 rounded border border-[#cbd5e1] bg-white/95 px-4 py-3"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-black text-[#0f172a]">
                        {item.name}
                      </span>
                      <span className="rounded bg-[#e2e8f0] px-2 py-0.5 text-[10px] font-extrabold uppercase text-[#475569]">
                        {item.category === 'boots'
                          ? 'Chuteira'
                          : item.category === 'recovery'
                            ? 'Energia'
                            : 'Estilo'}
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs font-semibold text-[#475569]">
                      {item.description}
                    </p>
                  </div>

                  {owned && item.category === 'boots' ? (
                    <button
                      type="button"
                      disabled={isEquipped}
                      onClick={() => handleEquipBoots(item.id)}
                      className={`shrink-0 rounded px-4 py-2 text-xs sm:text-sm font-black ${
                        isEquipped
                          ? 'border border-[#15803d] bg-[#dcfce7] text-[#15803d]'
                          : 'nss-btn text-[#1f2937]'
                      }`}
                    >
                      {isEquipped ? 'Equipada' : 'Equipar'}
                    </button>
                  ) : owned ? (
                    <span className="shrink-0 rounded border border-[#15803d]/40 bg-[#dcfce7] px-4 py-2 text-xs sm:text-sm font-black text-[#15803d]">
                      Adquirido
                    </span>
                  ) : (
                    <button
                      type="button"
                      disabled={!canAfford}
                      onClick={() => handleBuyItem(item.id)}
                      className={`shrink-0 rounded px-4 py-2 text-xs sm:text-sm font-black ${
                        canAfford
                          ? 'nss-btn nss-btn-active text-[#0f2910]'
                          : 'cursor-not-allowed border border-[#94a3b8] bg-[#cbd5e1] text-[#64748b]'
                      }`}
                    >
                      {formatBrl(item.price)}
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
      {activeTab === 'mercado' && (
        <div className="flex min-h-0 flex-1 flex-col gap-3">
          <div className="nss-silver-bar flex flex-wrap items-center justify-between gap-2 rounded-t px-4 py-2">
            <span className="text-base font-black tracking-wide text-[#1f2937]">
              Mercado de Transferências • Agentes &amp; Contratos
            </span>
            <div className="flex items-center gap-2">
              <span
                className={`rounded px-2.5 py-1 text-xs font-black ${
                  windowOpen
                    ? 'bg-[#14532d] text-[#86efac]'
                    : 'bg-[#1e293b] text-slate-300'
                }`}
              >
                {windowOpen ? 'JANELA ABERTA' : 'SONDAGENS ATIVAS'}
              </span>
              <button
                type="button"
                onClick={handleScoutMarket}
                className="nss-btn nss-btn-active rounded px-3 py-1 text-xs font-black text-[#0f2910]"
              >
                Pedir Propostas ao Agente
              </button>
            </div>
          </div>

          {feedbackMsg && (
            <div className="rounded border border-[#16a34a]/50 bg-[#14261c]/90 px-4 py-2 text-center text-sm font-bold text-[#86efac]">
              {feedbackMsg}
            </div>
          )}

          <div className="grid min-h-0 flex-1 gap-3.5 lg:grid-cols-[1fr_1.25fr]">
            {/* Coluna Esquerda: Contrato Atual + Catálogo de Agentes */}
            <div className="flex min-h-0 flex-col gap-3">
              {/* Contrato Atual */}
              <div className="rounded border border-[#8a94a2] bg-[#e2e8f0]/92 p-3.5">
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-sm font-black text-[#0f172a]">
                    Contrato Atual • {userClub.name}
                  </span>
                  <span className="rounded bg-[#1e293b] px-2 py-0.5 text-xs font-black text-[#4ade80]">
                    {divisionMeta.shortName}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
                  <div className="rounded border border-[#cbd5e1] bg-white p-2 text-center">
                    <p className="font-bold text-[#64748b]">Salário</p>
                    <p className="text-sm font-black text-[#15803d]">
                      {formatBrl(player.weeklyWage)}/sem
                    </p>
                  </div>
                  <div className="rounded border border-[#cbd5e1] bg-white p-2 text-center">
                    <p className="font-bold text-[#64748b]">Bônus/Gol</p>
                    <p className="text-sm font-black text-[#0f172a]">
                      {formatBrl(player.contract?.goalBonus ?? 40)}
                    </p>
                  </div>
                  <div className="rounded border border-[#cbd5e1] bg-white p-2 text-center">
                    <p className="font-bold text-[#64748b]">Restante</p>
                    <p className="text-sm font-black text-[#0f172a]">
                      {player.contract?.seasonsRemaining ?? 2} temp.
                    </p>
                  </div>
                  <div className="rounded border border-[#cbd5e1] bg-white p-2 text-center">
                    <p className="font-bold text-[#64748b]">Multa</p>
                    <p className="text-sm font-black text-[#b45309]">
                      {formatBrl(player.contract?.releaseClause ?? marketValue * 2)}
                    </p>
                  </div>
                </div>
              </div>

              {/* Agentes Empresários */}
              <div className="flex min-h-0 flex-1 flex-col rounded border border-[#8a94a2] bg-[#e2e8f0]/92 p-3.5">
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-sm font-black text-[#0f172a]">
                    Empresário Atual: {currentAgent.name}
                  </span>
                  <span className="text-xs font-extrabold text-[#475569]">
                    Comissão {currentAgent.commissionPct}% · +{currentAgent.negotiationBoostPct}% teto
                  </span>
                </div>
                <div className="grid flex-1 auto-rows-fr gap-2">
                  {AGENTS_CATALOG.map((ag) => {
                    const isCurrent = (player.agentId ?? 'none') === ag.id;
                    const meetsReq = overall >= ag.minOvr || player.fame >= ag.minFame;
                    const canAfford = player.money >= ag.hireCost;
                    const disabled = isCurrent || !meetsReq || !canAfford;

                    return (
                      <div
                        key={ag.id}
                        className={`flex items-center justify-between gap-3 rounded border px-3 py-2 ${
                          isCurrent
                            ? 'border-[#15803d] bg-[#dcfce7]/90'
                            : 'border-[#cbd5e1] bg-white/95'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="text-sm font-black text-[#0f172a]">
                              {ag.name}
                            </span>
                            <span className="rounded bg-[#e2e8f0] px-1.5 py-0.5 text-[10px] font-extrabold text-[#475569]">
                              {ag.agency}
                            </span>
                          </div>
                          <p className="text-xs font-semibold text-[#475569]">
                            {ag.description}
                          </p>
                          {!meetsReq && (
                            <p className="text-[11px] font-bold text-[#b91c1c]">
                              Requer OVR {ag.minOvr}+ ou Fama {ag.minFame}+
                            </p>
                          )}
                        </div>
                        {isCurrent ? (
                          <span className="shrink-0 rounded border border-[#15803d]/40 bg-[#dcfce7] px-3 py-1.5 text-xs font-black text-[#15803d]">
                            Contratado
                          </span>
                        ) : (
                          <button
                            type="button"
                            disabled={disabled}
                            onClick={() => handleHireAgent(ag.id)}
                            className={`shrink-0 rounded px-3 py-1.5 text-xs font-black ${
                              !disabled
                                ? 'nss-btn text-[#0f2910]'
                                : 'cursor-not-allowed border border-[#94a3b8] bg-[#cbd5e1] text-[#64748b]'
                            }`}
                          >
                            {ag.hireCost === 0 ? 'Dispensar' : formatBrl(ag.hireCost)}
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Coluna Direita: Propostas de Clubes & Renovação */}
            <div className="flex min-h-0 flex-col rounded border border-[#8a94a2] bg-[#e2e8f0]/92 p-3.5">
              <div className="mb-2.5 flex items-center justify-between">
                <span className="text-sm font-black text-[#0f172a]">
                  Propostas Oficiais ({activeOffers.length} ativas)
                </span>
                <span className="text-xs font-bold text-[#475569]">
                  Valor de Mercado: <strong className="text-[#0f172a]">{formatBrl(marketValue)}</strong>
                </span>
              </div>

              {(career.transferOffers ?? []).length === 0 ? (
                <div className="flex flex-1 flex-col items-center justify-center gap-3 rounded border border-dashed border-[#94a3b8] bg-white/75 p-6 text-center">
                  <p className="text-sm font-black text-[#1e293b]">
                    Nenhuma proposta na mesa no momento.
                  </p>
                  <p className="max-w-md text-xs font-semibold text-[#475569]">
                    Propostas chegam automaticamente na abertura da janela de meio de temporada
                    (Rodada 15) e ao fim da temporada — ou peça agora ao seu empresário para
                    sondar clubes interessados!
                  </p>
                  <button
                    type="button"
                    onClick={handleScoutMarket}
                    className="nss-btn nss-btn-active rounded px-4 py-2 text-sm font-black text-[#0f2910]"
                  >
                    Sondar Mercado Agora
                  </button>
                </div>
              ) : (
                <div className="flex flex-1 flex-col gap-2.5 overflow-y-auto">
                  {(career.transferOffers ?? []).map((offer) => {
                    const offerClub = getClubById(offer.clubId, ALL_CLUBS);
                    const isActive =
                      offer.status === 'pending' || offer.status === 'negotiating';
                    return (
                      <div
                        key={offer.id}
                        className={`flex flex-wrap items-center justify-between gap-3 rounded border px-4 py-3 ${
                          isActive
                            ? 'border-[#94a3b8] bg-white shadow-sm'
                            : 'border-[#cbd5e1] bg-slate-100/80 opacity-75'
                        }`}
                      >
                        <div className="flex min-w-0 flex-1 items-center gap-3">
                          {offerClub && (
                            <span
                              className="inline-flex h-10 w-12 shrink-0 items-center justify-center rounded border border-black/25 text-xs font-black"
                              style={{
                                backgroundColor: offerClub.primaryColor,
                                color: offerClub.secondaryColor,
                              }}
                            >
                              {offerClub.shortName}
                            </span>
                          )}
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-sm font-black text-[#0f172a]">
                                {offer.clubName}
                              </span>
                              <span className="rounded bg-[#1e293b] px-2 py-0.5 text-[10px] font-black text-white">
                                {DIVISION_META[offer.division].shortName} · OVR {offer.clubOverall}
                              </span>
                              {offer.isRenewal && (
                                <span className="rounded bg-[#fef3c7] px-2 py-0.5 text-[10px] font-black text-[#b45309]">
                                  RENOVAÇÃO
                                </span>
                              )}
                            </div>
                            <p className="mt-0.5 text-xs font-bold text-[#334155]">
                              {formatBrl(offer.offeredWage)}/sem • Bônus/gol:{' '}
                              {formatBrl(offer.offeredGoalBonus)} • Luvas:{' '}
                              {formatBrl(offer.offeredSigningBonus)} • {offer.contractSeasons} anos
                            </p>
                            <p className="truncate text-[11px] font-semibold text-[#64748b]">
                              {offer.lastClubResponse}
                            </p>
                          </div>
                        </div>

                        {isActive ? (
                          <button
                            type="button"
                            onClick={() => setNegotiatingOfferId(offer.id)}
                            className="nss-btn nss-btn-active shrink-0 rounded px-4 py-2 text-xs sm:text-sm font-black text-[#0f2910]"
                          >
                            Negociar / Assinar
                          </button>
                        ) : (
                          <span className="shrink-0 rounded bg-slate-200 px-3 py-1.5 text-xs font-extrabold uppercase text-slate-600">
                            {offer.status === 'accepted'
                              ? 'Assinado'
                              : offer.status === 'rejected'
                                ? 'Recusada'
                                : 'Encerrada'}
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {savesModalOpen && (
        <SaveManagerModal
          activeSlotId={activeSlotId}
          hasActiveCareer={Boolean(career)}
          slots={saveSlots}
          onSaveSlot={saveToSlot}
          onLoadSlot={loadFromSlot}
          onDeleteSlot={deleteSlot}
          onExportJson={exportCareerJson}
          onImportJson={importCareerJson}
          onClose={() => setSavesModalOpen(false)}
        />
      )}

      {newspaperOpen && latestNewspaper && (
        <NewspaperModal
          edition={latestNewspaper}
          onClose={() => setNewspaperOpen(false)}
        />
      )}

      {negotiatingOffer && (
        <TransferNegotiationModal
          offer={negotiatingOffer}
          agentId={player.agentId ?? 'none'}
          onCounter={(terms) => {
            const res = counterOffer(negotiatingOffer.id, terms);
            if (res.message) setFeedbackMsg(res.message);
          }}
          onAccept={() => {
            const res = acceptOffer(negotiatingOffer.id);
            if (res.message) setFeedbackMsg(res.message);
            if (res.ok) {
              setNegotiatingOfferId(null);
            }
          }}
          onReject={() => {
            rejectOffer(negotiatingOffer.id);
            setNegotiatingOfferId(null);
            setFeedbackMsg('Proposta recusada.');
          }}
          onClose={() => setNegotiatingOfferId(null)}
        />
      )}
    </StadiumFrame>
  );
}
