import { useMemo, useState } from 'react';
import { RotateCcw, Star } from 'lucide-react';
import {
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
  getTrainingSpec,
  MAX_TRAININGS_PER_WEEK,
  POSITION_LABELS,
  RECOVERY_COST,
  RECOVERY_ENERGY_GAIN,
  SKILL_LABELS,
  SKILL_ORDER,
  type SkillKey,
} from '@/simulation/career';
import {
  computeStandings,
  computeTopScorers,
  getClubFixtureForRound,
  getRoundFixtures,
} from '@/simulation/leagueEngine';
import { useGameStore } from '@/store/gameStore';
import { StadiumFrame, type MenuTabId } from '@/ui/components/StadiumFrame';
import { CreatePlayerScreen } from '@/ui/screens/CreatePlayerScreen';
import {
  QuickMatchScreen,
  type CareerMatchFinishedPayload,
} from '@/ui/screens/QuickMatchScreen';
import { TrainingArenaScreen } from '@/ui/screens/TrainingArenaScreen';

function StarRow({ count, max = 10 }: { count: number; max?: number }) {
  return (
    <div className="flex items-center gap-0.5">
      {Array.from({ length: max }).map((_, i) => (
        <Star
          key={i}
          className={`h-3.5 w-3.5 ${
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

export function App() {
  const {
    version,
    activeScreen,
    career,
    ballStyle,
    setActiveScreen,
    setBallStyle,
    startNewCareer,
    resetCareer,
    trainSkill,
    recoverEnergy,
    finishCareerMatch,
  } = useGameStore();

  const [activeTab, setActiveTab] = useState<MenuTabId>('perfil');
  const [leagueSubTab, setLeagueSubTab] = useState<LeagueSubTab>('tabela');
  const [feedbackMsg, setFeedbackMsg] = useState<string | null>(null);

  const standings = useMemo(
    () => (career ? computeStandings(career.season, SERIES_D_CLUBS) : []),
    [career],
  );
  const topScorers = useMemo(
    () => (career ? computeTopScorers(career.season, SERIES_D_CLUBS, 12) : []),
    [career],
  );

  const userClub = career
    ? getClubById(career.player.clubId, SERIES_D_CLUBS) ?? SERIES_D_CLUBS[0]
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
          SERIES_D_CLUBS,
        ) ?? SERIES_D_CLUBS[1]
      : SERIES_D_CLUBS[1];

  const careerMatchConfig = useMemo<MatchEngineConfig | undefined>(() => {
    if (!career || !nextFixture) return undefined;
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
      homeAiProfile: buildPresetProfile('D', userClub.tacticalStyle),
      awayAiProfile: buildPresetProfile('D', opponentClub.tacticalStyle),
      playerJerseyNumber: career.player.appearance.jerseyNumber,
      initialPlayerStamina: career.player.energy,
      playerSkills: {
        pace: career.player.skills.pace,
        curve: career.player.skills.curve,
        passing: career.player.skills.passing,
        shooting: career.player.skills.shooting,
        dribbling: career.player.skills.dribbling,
      },
      ballStyle,
    };
  }, [career, nextFixture, userClub, opponentClub, ballStyle]);

  const arenaConfig = useMemo(
    () => ({
      ballStyle,
      homeKit: career
        ? buildClubKitPalette(userClub, career.player.appearance)
        : undefined,
      playerJerseyNumber: career?.player.appearance.jerseyNumber,
      playerSkills: career
        ? {
            pace: career.player.skills.pace,
            curve: career.player.skills.curve,
            passing: career.player.skills.passing,
            shooting: career.player.skills.shooting,
            dribbling: career.player.skills.dribbling,
          }
        : undefined,
    }),
    [ballStyle, career, userClub],
  );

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
      <CreatePlayerScreen
        version={version}
        onCreate={(input) => {
          startNewCareer(input);
          setFeedbackMsg(null);
          setActiveTab('perfil');
        }}
        onQuickMatch={() => setActiveScreen('sprint2_match')}
        onArena={() => setActiveScreen('sprint1_arena')}
      />
    );
  }

  const { player, season } = career;
  const userStandingIdx = standings.findIndex((r) => r.clubId === player.clubId);
  const userRank = userStandingIdx >= 0 ? userStandingIdx + 1 : 1;
  const overall = computeOverall(player.skills);
  const avgRating = computeAverageRating(player.seasonStats);
  const marketValue = computeMarketValue(player);
  const fameStars = Math.max(1, Math.min(10, Math.round(player.fame / 10)));
  const seasonProgressPct = Math.round(
    ((season.finished ? season.totalRounds : season.currentRound - 1) /
      season.totalRounds) *
      100,
  );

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

  const handlePrimaryPlay = () => {
    if (season.finished) {
      resetCareer();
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
          ? 'NOVA CARREIRA'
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
        <div className="space-y-2.5">
          <div className="nss-silver-bar flex items-center justify-between rounded-t px-3 py-1">
            <span className="text-sm font-black tracking-wide text-[#1f2937]">
              Hub Semanal • Semana {career.week} • {POSITION_LABELS[player.position]} ({player.age} anos)
            </span>
            <span className="rounded bg-[#1e293b] px-2 py-0.5 text-[11px] font-black text-[#4ade80]">
              OVR {overall}
            </span>
          </div>

          <div className="grid gap-2.5 md:grid-cols-[1.3fr_1fr]">
            {/* Coluna esquerda: Clube, Posição, Média, Valor, Fama */}
            <div className="space-y-2">
              <div className="grid grid-cols-2 overflow-hidden rounded border border-[#2b3038] shadow-sm">
                <div
                  className="px-3 py-1.5 text-center text-sm font-black tracking-wide"
                  style={{
                    backgroundColor: userClub.primaryColor,
                    color: userClub.secondaryColor,
                  }}
                >
                  {userClub.name.toUpperCase()}
                </div>
                <div className="nss-dark-bar px-3 py-1.5 text-center text-sm font-bold text-white">
                  {userRank}º • Série D Brasil
                </div>
              </div>

              <div className="grid grid-cols-3 gap-1.5">
                <div className="flex overflow-hidden rounded border border-[#7c8796]">
                  <div className="nss-silver-bar flex-1 px-1.5 py-1 text-center text-[11px] font-extrabold text-[#334155]">
                    Média
                  </div>
                  <div className="nss-dark-bar flex-1 px-1.5 py-1 text-center text-xs font-black text-white">
                    {avgRating.toFixed(1)}
                  </div>
                </div>
                <div className="flex overflow-hidden rounded border border-[#7c8796]">
                  <div className="nss-silver-bar flex-1 px-1.5 py-1 text-center text-[11px] font-extrabold text-[#334155]">
                    Valor
                  </div>
                  <div className="nss-dark-bar flex-1 px-1.5 py-1 text-center text-xs font-black text-[#fef08a]">
                    {formatBrl(marketValue)}
                  </div>
                </div>
                <div className="flex overflow-hidden rounded border border-[#7c8796]">
                  <div className="nss-silver-bar flex-1 px-1.5 py-1 text-center text-[11px] font-extrabold text-[#334155]">
                    Salário
                  </div>
                  <div className="nss-dark-bar flex-1 px-1.5 py-1 text-center text-xs font-black text-[#4ade80]">
                    R${player.weeklyWage}
                  </div>
                </div>
              </div>

              <div className="flex items-center overflow-hidden rounded border border-[#7c8796]">
                <div className="nss-silver-bar w-20 px-2 py-1 text-center text-xs font-extrabold text-[#334155]">
                  Fama
                </div>
                <div className="nss-dark-bar flex flex-1 items-center justify-center px-2 py-1">
                  <StarRow count={fameStars} max={10} />
                </div>
                <div className="nss-dark-bar border-l border-white/15 px-2.5 py-1 text-[11px] font-extrabold text-slate-200">
                  {player.seasonStats.goals}G · {player.seasonStats.assists}A
                </div>
              </div>
            </div>

            {/* Coluna direita: Agenda do Próximo Jogo */}
            <div className="flex flex-col justify-between gap-2 rounded border border-[#7c8796] bg-[#e2e8f0]/90 p-2">
              {season.finished ? (
                <div className="space-y-1.5 text-center">
                  <p className="text-xs font-black text-[#15803d]">
                    TEMPORADA {season.seasonYear} ENCERRADA!
                  </p>
                  <p className="text-xs font-bold text-[#1e293b]">
                    Posição final: <strong>{userRank}º lugar</strong>{' '}
                    {userRank <= 4 ? '🏆 ACESSO GARANTIDO (G4)!' : '• Permaneceu na Série D'}
                  </p>
                  <p className="text-[11px] font-semibold text-[#475569]">
                    {player.seasonStats.matchesPlayed} jogos • {player.seasonStats.goals} gols •{' '}
                    {player.seasonStats.assists} assist. • Nota {avgRating.toFixed(1)}
                  </p>
                </div>
              ) : (
                <>
                  <div className="flex items-center justify-between text-[11px] font-extrabold text-[#334155]">
                    <span>
                      PRÓXIMO JOGO • RODADA {season.currentRound}/{season.totalRounds}
                    </span>
                    <span className="rounded bg-[#1e293b] px-1.5 py-0.5 text-[10px] text-white">
                      {userIsHomeInFixture ? 'EM CASA' : 'FORA'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2 rounded border border-[#94a3b8] bg-white px-2.5 py-1.5">
                    <span
                      className="rounded border border-black/25 px-2 py-0.5 text-xs font-black"
                      style={{
                        backgroundColor: userClub.primaryColor,
                        color: userClub.secondaryColor,
                      }}
                    >
                      {userClub.shortName}
                    </span>
                    <span className="text-xs font-black text-[#475569]">VS</span>
                    <div className="flex items-center gap-1.5 text-right">
                      <div className="leading-tight">
                        <p className="text-xs font-black text-[#0f172a]">
                          {opponentClub.name}
                        </p>
                        <p className="text-[10px] font-semibold text-[#475569]">
                          OVR {opponentClub.overall} • {opponentClub.city}/{opponentClub.state}
                        </p>
                      </div>
                      <span
                        className="rounded border border-black/25 px-2 py-0.5 text-xs font-black"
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

              <div className="grid grid-cols-3 gap-1.5">
                <button
                  type="button"
                  onClick={() => setActiveScreen('sprint1_arena')}
                  className="nss-btn rounded px-2 py-1 text-center text-[11px] font-extrabold text-[#1f2937]"
                >
                  Arena
                </button>
                <button
                  type="button"
                  onClick={() => setActiveScreen('sprint2_match')}
                  className="nss-btn rounded px-2 py-1 text-center text-[11px] font-extrabold text-[#1f2937]"
                >
                  Amistoso
                </button>
                <button
                  type="button"
                  onClick={resetCareer}
                  title="Reiniciar e criar novo atleta"
                  className="nss-btn flex items-center justify-center gap-1 rounded px-2 py-1 text-[11px] font-extrabold text-[#991b1b]"
                >
                  <RotateCcw className="h-3 w-3" />
                  Nova
                </button>
              </div>
            </div>
          </div>

          {/* Resumo da última rodada jogada */}
          {career.lastMatchSummary && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded border border-[#16a34a]/60 bg-[#14261c]/90 px-3 py-1.5 text-xs text-white">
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
              <span className="font-extrabold text-[#fef08a]">
                +{formatBrl(career.lastMatchSummary.wageEarned + career.lastMatchSummary.bonusEarned)}{' '}
                <span className="text-[10px] font-normal text-slate-300">
                  (salário + bônus)
                </span>
              </span>
            </div>
          )}

          {/* 4 Barras de Status Reais + Personalização da Bola */}
          <div className="grid gap-2 sm:grid-cols-2">
            {[
              { label: 'Felicidade', pct: player.happiness },
              { label: 'Habilidades (OVR)', pct: overall },
              { label: 'Energia Semanal', pct: player.energy },
              { label: 'Temporada Série D', pct: seasonProgressPct },
            ].map((bar) => (
              <div key={bar.label} className="nss-silver-bar rounded p-1.5">
                <p className="mb-1 text-center text-[11px] font-extrabold text-[#1f2937]">
                  {bar.label}
                </p>
                <div className="h-4 w-full overflow-hidden rounded-sm border border-[#475569] bg-[#5a6370]">
                  <div
                    className="nss-green-fill flex h-full items-center justify-center text-[11px] font-black text-[#082906]"
                    style={{ width: `${Math.max(4, Math.min(100, bar.pct))}%` }}
                  >
                    {bar.pct}%
                  </div>
                </div>
              </div>
            ))}
          </div>

          <div className="nss-silver-bar flex flex-wrap items-center justify-between gap-2 rounded px-2.5 py-1.5">
            <span className="text-[11px] font-extrabold text-[#1f2937]">
              Personalizar Bola em Campo:
            </span>
            <div className="flex flex-wrap gap-1.5">
              {BALL_STYLES.map((style) => (
                <button
                  key={style.id}
                  type="button"
                  onClick={() => setBallStyle(style.id)}
                  className={`flex items-center gap-1.5 rounded border px-2 py-0.5 text-[11px] font-extrabold transition ${
                    ballStyle === style.id
                      ? 'border-[#15803d] bg-[#32f028]/35 text-[#082406]'
                      : 'border-[#94a3b8] bg-white/85 text-[#334155] hover:bg-white'
                  }`}
                >
                  <span
                    className="inline-block h-3 w-3 rounded-full border border-black/40"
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
        <div className="space-y-2">
          <div className="nss-silver-bar flex items-center justify-between rounded-t px-3 py-1">
            <span className="text-sm font-black tracking-wide text-[#1f2937]">
              Série D Brasil {season.seasonYear} • 16 Clubes (G4 sobe)
            </span>
            <div className="flex gap-1">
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
                  className={`nss-btn rounded px-2 py-0.5 text-[11px] font-extrabold ${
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
            <div className="max-h-[305px] overflow-y-auto rounded border border-[#64748b] bg-white/95 shadow">
              <div className="nss-dark-bar sticky top-0 grid grid-cols-[30px_1fr_28px_28px_28px_28px_36px_38px] px-2 py-1 text-[11px] font-extrabold text-white">
                <span>#</span>
                <span>Clube</span>
                <span className="text-center">J</span>
                <span className="text-center">V</span>
                <span className="text-center">E</span>
                <span className="text-center">D</span>
                <span className="text-center">SG</span>
                <span className="text-right">Pts</span>
              </div>
              {standings.map((row, idx) => {
                const isUserClub = row.clubId === player.clubId;
                const isG4 = idx < 4;
                return (
                  <div
                    key={row.clubId}
                    className={`grid grid-cols-[30px_1fr_28px_28px_28px_28px_36px_38px] items-center border-t border-[#cbd5e1] px-2 py-1 text-xs font-bold ${
                      isUserClub
                        ? 'bg-[#32f028]/35 text-[#082406]'
                        : idx % 2 === 0
                          ? 'bg-white text-[#1f2937]'
                          : 'bg-[#eef2f6] text-[#1f2937]'
                    }`}
                  >
                    <span
                      className={`font-black ${isG4 ? 'text-[#15803d]' : 'text-[#475569]'}`}
                    >
                      {idx + 1}º
                    </span>
                    <div className="flex min-w-0 items-center gap-1.5">
                      <span
                        className="inline-flex h-5 w-8 shrink-0 items-center justify-center rounded border border-black/25 text-[9px] font-black"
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
          )}

          {leagueSubTab === 'artilharia' && (
            <div className="max-h-[305px] overflow-y-auto rounded border border-[#64748b] bg-white/95 shadow">
              <div className="nss-dark-bar grid grid-cols-[34px_1fr_64px_54px] px-3 py-1 text-xs font-extrabold text-white">
                <span>#</span>
                <span>Jogador</span>
                <span className="text-center">Clube</span>
                <span className="text-right">Gols</span>
              </div>
              {topScorers.length === 0 ? (
                <p className="p-4 text-center text-xs font-semibold text-[#475569]">
                  Nenhum gol marcado ainda. Jogue a Rodada 1 para inaugurar a artilharia!
                </p>
              ) : (
                topScorers.map((scorer, idx) => (
                  <div
                    key={`${scorer.clubId}-${scorer.playerName}-${idx}`}
                    className={`grid grid-cols-[34px_1fr_64px_54px] items-center border-t border-[#cbd5e1] px-3 py-1.5 text-xs font-bold ${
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
            <div className="max-h-[305px] space-y-1 overflow-y-auto rounded border border-[#64748b] bg-[#e2e8f0]/90 p-2">
              {displayedRoundFixtures.map((f) => {
                const h = getClubById(f.homeClubId);
                const a = getClubById(f.awayClubId);
                const isUserMatch =
                  f.homeClubId === player.clubId || f.awayClubId === player.clubId;
                return (
                  <div
                    key={f.id}
                    className={`grid grid-cols-[1fr_70px_1fr] items-center rounded border px-2.5 py-1 text-xs font-bold ${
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
        <div className="space-y-2">
          <div className="nss-silver-bar flex flex-wrap items-center justify-between gap-2 rounded-t px-3 py-1">
            <span className="text-sm font-black tracking-wide text-[#1f2937]">
              Treino Semanal ({career.trainedThisWeek}/{MAX_TRAININGS_PER_WEEK} feitos)
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={handleRecover}
                className="nss-btn rounded px-2 py-0.5 text-[11px] font-extrabold text-[#15803d]"
              >
                Fisioterapia (+{RECOVERY_ENERGY_GAIN}% En · {formatBrl(RECOVERY_COST)})
              </button>
              <button
                type="button"
                onClick={() => setActiveScreen('sprint1_arena')}
                className="nss-btn rounded px-2 py-0.5 text-[11px] font-extrabold text-[#334155]"
              >
                Praticar na Arena
              </button>
            </div>
          </div>

          {feedbackMsg && (
            <div className="rounded border border-[#16a34a]/50 bg-[#14261c]/90 px-3 py-1 text-center text-xs font-bold text-[#86efac]">
              {feedbackMsg}
            </div>
          )}

          <div className="space-y-1.5 rounded border border-[#8a94a2] bg-[#e2e8f0]/90 p-2.5">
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
                  className="grid grid-cols-[130px_1fr_42px_118px] items-center gap-2"
                >
                  <div className="nss-silver-bar rounded px-2 py-1 text-xs font-extrabold text-[#1f2937]">
                    {SKILL_LABELS[skillKey]}
                  </div>
                  <div className="nss-dark-bar flex items-center justify-center rounded px-2 py-1">
                    <StarRow count={stars} max={10} />
                  </div>
                  <div className="nss-dark-bar rounded py-1 text-center text-xs font-black text-white tabular-nums">
                    {val}
                  </div>
                  <button
                    type="button"
                    disabled={disabled}
                    onClick={() => handleTrain(skillKey)}
                    className={`rounded py-1 text-center text-[11px] font-extrabold ${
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
    </StadiumFrame>
  );
}
