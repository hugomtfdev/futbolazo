import { useState } from 'react';
import { Star } from 'lucide-react';
import { useGameStore } from '@/store/gameStore';
import { SERIES_D_PREVIEW_CLUBS } from '@/data/brazilianLeague';
import { TrainingArenaScreen } from '@/ui/screens/TrainingArenaScreen';
import { QuickMatchScreen } from '@/ui/screens/QuickMatchScreen';
import { StadiumFrame, type MenuTabId } from '@/ui/components/StadiumFrame';

const PREVIEW_SKILLS = [
  { name: 'Velocidade', stars: 6, value: '6.0' },
  { name: 'Categoria (Curva)', stars: 5, value: '5.0' },
  { name: 'Desarme', stars: 3, value: '3.0' },
  { name: 'Drible', stars: 5, value: '5.0' },
  { name: 'Passe', stars: 5, value: '5.0' },
  { name: 'Chute', stars: 6, value: '6.0' },
  { name: 'Cabeceio', stars: 4, value: '4.0' },
];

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

export function App() {
  const { version, activeScreen, setActiveScreen } = useGameStore();
  const [activeTab, setActiveTab] = useState<MenuTabId>('perfil');

  if (activeScreen === 'sprint1_arena') {
    return <TrainingArenaScreen onExit={() => setActiveScreen('home')} />;
  }

  if (activeScreen === 'sprint2_match') {
    return <QuickMatchScreen onExit={() => setActiveScreen('home')} />;
  }

  return (
    <StadiumFrame
      version={version}
      activeTab={activeTab}
      onSelectTab={setActiveTab}
      onPlayArena={() => setActiveScreen('sprint1_arena')}
    >
      {activeTab === 'perfil' && (
        <div className="space-y-2.5">
          {/* Título da seção estilo barra prata glossy */}
          <div className="nss-silver-bar rounded-t py-1 text-center text-sm font-black tracking-wide text-[#1f2937]">
            Perfil do Atleta • Carreira Brasileira
          </div>

          <div className="grid gap-2.5 md:grid-cols-[1.35fr_1fr]">
            {/* Coluna esquerda: Clube, Liga, Média, Valor, Fama */}
            <div className="space-y-2">
              <div className="grid grid-cols-2 overflow-hidden rounded border border-[#2b3038] shadow-sm">
                <div className="nss-red-fill px-3 py-1.5 text-center text-sm font-black tracking-wide text-white">
                  ATLÉTICO DA SERRA
                </div>
                <div className="nss-dark-bar px-3 py-1.5 text-center text-sm font-bold text-white">
                  1º • Série D Brasil
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div className="flex overflow-hidden rounded border border-[#7c8796]">
                  <div className="nss-silver-bar flex-1 px-2 py-1 text-center text-xs font-extrabold text-[#334155]">
                    Média
                  </div>
                  <div className="nss-dark-bar flex-1 px-2 py-1 text-center text-sm font-black text-white">
                    7.4
                  </div>
                </div>
                <div className="flex overflow-hidden rounded border border-[#7c8796]">
                  <div className="nss-silver-bar flex-1 px-2 py-1 text-center text-xs font-extrabold text-[#334155]">
                    Valor
                  </div>
                  <div className="nss-dark-bar flex-1 px-2 py-1 text-center text-sm font-black text-[#fef08a]">
                    R$ 85K
                  </div>
                </div>
              </div>

              <div className="flex items-center overflow-hidden rounded border border-[#7c8796]">
                <div className="nss-silver-bar w-20 px-2 py-1.5 text-center text-xs font-extrabold text-[#334155]">
                  Fama
                </div>
                <div className="nss-dark-bar flex flex-1 items-center justify-center px-2 py-1.5">
                  <StarRow count={3} max={10} />
                </div>
              </div>
            </div>

            {/* Coluna direita: Ações rápidas */}
            <div className="flex flex-col justify-between gap-2">
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setActiveScreen('sprint2_match')}
                  className="nss-btn nss-btn-active rounded px-2.5 py-2 text-center text-xs font-black text-[#14532d]"
                >
                  ▶ Partida Rápida
                </button>
                <button
                  type="button"
                  onClick={() => setActiveScreen('sprint1_arena')}
                  className="nss-btn rounded px-2.5 py-2 text-center text-xs font-black text-[#1f2937]"
                >
                  Arena de Treino
                </button>
              </div>
              <button
                type="button"
                onClick={() => setActiveTab('habilidades')}
                className="nss-btn rounded px-3 py-1.5 text-center text-xs font-extrabold text-[#1f2937]"
              >
                Minhas Habilidades &amp; Curva
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('liga')}
                className="nss-btn rounded px-3 py-1.5 text-center text-xs font-extrabold text-[#1f2937]"
              >
                Clubes da Série D (Prévia)
              </button>
            </div>
          </div>

          {/* 4 Barras de Status (Felicidade, Habilidades, Estilo de Vida, Realizações — igual print 7!) */}
          <div className="grid gap-2.5 pt-1 sm:grid-cols-2">
            {[
              { label: 'Felicidade', pct: 92 },
              { label: 'Habilidades', pct: 48 },
              { label: 'Estilo de Vida', pct: 35 },
              { label: 'Realizações', pct: 20 },
            ].map((bar) => (
              <div
                key={bar.label}
                className="nss-silver-bar rounded p-2"
              >
                <p className="mb-1 text-center text-xs font-extrabold text-[#1f2937]">
                  {bar.label}
                </p>
                <div className="h-5 w-full overflow-hidden rounded-sm border border-[#475569] bg-[#5a6370]">
                  <div
                    className="nss-green-fill flex h-full items-center justify-center text-xs font-black text-[#082906]"
                    style={{ width: `${bar.pct}%` }}
                  >
                    {bar.pct}%
                  </div>
                </div>
              </div>
            ))}
          </div>

          <div className="rounded border border-[#475569]/70 bg-[#1e293b]/80 px-3 py-2 text-center text-xs font-semibold text-white">
            Sprint 2.1 ativa: Base da Partida 11v11 (22 atletas em formação 4-4-2, dois goleiros,
            relógio 0&apos;–90&apos;, placar e saída de bola). Clique em{' '}
            <span className="font-black text-[#4ade80]">Partida Rápida</span> para testar!
          </div>
        </div>
      )}

      {activeTab === 'liga' && (
        <div className="space-y-2.5">
          <div className="nss-silver-bar rounded-t py-1 text-center text-sm font-black tracking-wide text-[#1f2937]">
            Série D — Liga Brasileira Fictícia (Semente Sprint 3)
          </div>

          <div className="overflow-hidden rounded border border-[#64748b] bg-white/90 shadow">
            <div className="nss-dark-bar grid grid-cols-[44px_1fr_110px_64px] px-3 py-1.5 text-xs font-extrabold text-white">
              <span>#</span>
              <span>Clube</span>
              <span>Cidade / UF</span>
              <span className="text-right">Força</span>
            </div>
            {SERIES_D_PREVIEW_CLUBS.map((club, idx) => (
              <div
                key={club.id}
                className={`grid grid-cols-[44px_1fr_110px_64px] items-center border-t border-[#cbd5e1] px-3 py-2 text-sm font-bold ${
                  idx === 0
                    ? 'bg-[#32f028]/35 text-[#0b2b0a]'
                    : idx % 2 === 0
                      ? 'bg-white/90 text-[#1f2937]'
                      : 'bg-[#e8edf3]/90 text-[#1f2937]'
                }`}
              >
                <span className="font-black">{idx + 1}º</span>
                <div className="flex items-center gap-2">
                  <span
                    className="inline-flex h-6 w-9 items-center justify-center rounded border border-[#1e293b]/40 text-[10px] font-black shadow-sm"
                    style={{
                      backgroundColor: club.primaryColor,
                      color: club.secondaryColor,
                    }}
                  >
                    {club.shortName}
                  </span>
                  <span>{club.name}</span>
                </div>
                <span className="text-xs font-semibold text-[#475569]">
                  {club.city} - {club.state}
                </span>
                <span className="text-right font-black text-[#15803d]">
                  OVR {club.overall}
                </span>
              </div>
            ))}
          </div>

          <p className="rounded border border-[#475569]/60 bg-[#1e293b]/80 px-3 py-2 text-center text-xs font-semibold text-white">
            Na Sprint 3, esta divisão será expandida para 16 clubes completos com calendário,
            artilharia e simulação automática das rodadas.
          </p>
        </div>
      )}

      {activeTab === 'habilidades' && (
        <div className="space-y-2">
          <div className="nss-silver-bar rounded-t py-1 text-center text-sm font-black tracking-wide text-[#1f2937]">
            Habilidades &amp; Treinamento em Campo
          </div>

          <div className="space-y-1.5 rounded border border-[#8a94a2] bg-[#e2e8f0]/85 p-2.5">
            {PREVIEW_SKILLS.map((skill) => (
              <div
                key={skill.name}
                className="grid grid-cols-[130px_1fr_44px_76px] items-center gap-2"
              >
                <div className="nss-silver-bar rounded px-2 py-1 text-xs font-extrabold text-[#1f2937]">
                  {skill.name}
                </div>
                <div className="nss-dark-bar flex items-center justify-center rounded px-2 py-1">
                  <StarRow count={skill.stars} max={10} />
                </div>
                <div className="nss-dark-bar rounded py-1 text-center text-xs font-black text-white">
                  {skill.value}
                </div>
                <button
                  type="button"
                  onClick={() => setActiveScreen('sprint1_arena')}
                  className="nss-btn rounded py-1 text-center text-xs font-extrabold text-[#15803d]"
                >
                  Treinar
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
    </StadiumFrame>
  );
}
