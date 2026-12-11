import { useMemo, useState } from 'react';
import { Newspaper, RotateCcw, Save, Star } from 'lucide-react';
import {
  ALL_CLUBS,
  DIVISION_META,
  getClubById,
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
    advanceNextSeason,
  } = useGameStore();

  const [activeTab, setActiveTab] = useState<MenuTabId>('perfil');
  const [leagueSubTab, setLeagueSubTab] = useState<LeagueSubTab>('tabela');
  const [storeFilter, setStoreFilter] = useState<StoreSubTab>('all');
  const [feedbackMsg, setFeedbackMsg] = useState<string | null>(null);
  const [savesModalOpen, setSavesModalOpen] = useState(false);
  const [newspaperOpen, setNewspaperOpen] = useState(false);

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
    </StadiumFrame>
  );
}
