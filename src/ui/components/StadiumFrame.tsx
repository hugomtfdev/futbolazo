import { type ReactNode } from 'react';
import {
  ArrowRight,
  Award,
  Briefcase,
  Flag,
  Home,
  HelpCircle,
  ShoppingBag,
  Trophy,
  Users,
  Zap,
} from 'lucide-react';

export type MenuTabId =
  | 'perfil'
  | 'liga'
  | 'copa'
  | 'habilidades'
  | 'relacoes'
  | 'loja'
  | 'mercado';

interface StadiumFrameProps {
  version: string;
  activeTab: MenuTabId;
  onSelectTab: (tab: MenuTabId) => void;
  onPlayAction: () => void;
  playButtonLabel?: string;
  nextStepLabel?: string;
  playerHeaderLabel?: string;
  bankLabel?: string;
  energyPct?: number;
  seasonLabel?: string;
  roundLabel?: string;
  marketOffersCount?: number;
  cupAlertsCount?: number;
  hideNavigation?: boolean;
  children: ReactNode;
}

/**
 * Moldura principal em tela cheia (estilo Classic Sports PC UI):
 * ocupa 100% da janela com barra superior, conteúdo central responsivo,
 * fundo esportivo e dock inferior fixo.
 */
export function StadiumFrame({
  version,
  activeTab,
  onSelectTab,
  onPlayAction,
  playButtonLabel = 'ENTRAR EM CAMPO',
  nextStepLabel = 'Arena de Treino',
  playerHeaderLabel = 'Promessa BR #9',
  bankLabel = 'R$ 1.500',
  energyPct = 100,
  seasonLabel = 'Ano 1',
  roundLabel = 'Pré-Temp.',
  marketOffersCount = 0,
  cupAlertsCount = 0,
  hideNavigation = false,
  children,
}: StadiumFrameProps) {
  return (
    <div className="nss-sky-bg relative flex h-screen w-screen flex-col justify-between overflow-hidden">
      {/* Nuvens suaves + Grama na base + Bola discreta no rodapé */}
      <div className="pointer-events-none absolute inset-x-0 bottom-12 z-0">
        <div className="mb-1 flex justify-between px-12 opacity-65">
          <div className="h-5 w-28 rounded-full bg-white/80 blur-[1px]" />
          <div className="h-6 w-36 rounded-full bg-white/85 blur-[1px]" />
        </div>
        <div
          className="h-6 w-full"
          style={{
            background:
              'linear-gradient(180deg, #32d615 0%, #1ea60b 55%, #158007 100%)',
            borderTop: '2px solid #59f53d',
          }}
        />
      </div>

      {/* Barra Superior Glossy */}
      <header className="nss-silver-bar relative z-10 flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 sm:px-6">
        <div className="flex items-center gap-2.5">
          <div className="nss-dark-bar rounded px-3.5 py-1.5 text-base font-black tracking-wider text-white">
            FUTBOLAZO
          </div>
          <div className="nss-dark-bar rounded px-4 py-1.5 text-base font-bold text-white">
            {playerHeaderLabel}
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          <div className="nss-dark-bar rounded px-3.5 py-1 text-center leading-tight text-white">
            <p className="text-[11px] text-slate-300">Banco</p>
            <p className="text-sm font-extrabold text-[#fef08a]">{bankLabel}</p>
          </div>
          <div className="nss-dark-bar w-28 rounded px-2.5 py-1 text-center text-white">
            <p className="text-[10px] leading-none text-slate-200">Energia</p>
            <div className="mt-1 h-3.5 w-full overflow-hidden rounded-sm border border-[#1c2228] bg-[#2a313a]">
              <div
                className="nss-green-fill flex h-full items-center justify-center text-[10px] font-black text-[#082406]"
                style={{ width: `${Math.max(0, Math.min(100, energyPct))}%` }}
              >
                {Math.round(energyPct)}%
              </div>
            </div>
          </div>
          <span
            title={`Futbolazo v${version} — Sprint 3`}
            className="nss-btn flex h-9 items-center gap-1.5 rounded px-2.5 text-xs font-bold text-[#1f2937]"
          >
            <HelpCircle className="h-4 w-4 text-[#16a34a]" />
            v{version}
          </span>
        </div>
      </header>

      {/* Conteúdo Principal da Tela (preenche toda a área útil) */}
      <main className="relative z-10 flex min-h-0 flex-1 flex-col overflow-y-auto px-4 py-3 sm:px-6 sm:py-4">
        <div className="mx-auto flex min-h-full w-full max-w-[1680px] flex-1 flex-col">
          {children}
        </div>
      </main>

      {/* Dock Inferior Padrão (Navegação + Botão Verde Avançar/Jogar) */}
      <footer className="nss-silver-bar relative z-10 flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 sm:px-6">
        <div className="flex items-center gap-2">
          <div className="nss-dark-bar rounded px-3 py-1 text-center leading-tight text-white">
            <p className="text-xs font-bold">{seasonLabel}</p>
            <p className="text-[11px] text-slate-200">{roundLabel}</p>
          </div>

          {!hideNavigation && (
            <>
              <button
                type="button"
                onClick={() => onSelectTab('perfil')}
                title="Perfil do Jogador"
                className={`nss-btn flex h-10 items-center gap-1.5 rounded px-3.5 text-sm font-extrabold text-[#1f2937] ${
                  activeTab === 'perfil' ? 'nss-btn-active' : ''
                }`}
              >
                <Home className="h-4 w-4 text-[#16a34a]" />
                <span className="hidden sm:inline">Perfil</span>
              </button>

              <button
                type="button"
                onClick={() => onSelectTab('liga')}
                title="Liga Brasileira (Séries D → A)"
                className={`nss-btn flex h-10 items-center gap-1.5 rounded px-3.5 text-sm font-extrabold text-[#1f2937] ${
                  activeTab === 'liga' ? 'nss-btn-active' : ''
                }`}
              >
                <Trophy className="h-4 w-4 text-[#d97706]" />
                <span className="hidden sm:inline">Ligas</span>
              </button>

              <button
                type="button"
                onClick={() => onSelectTab('copa')}
                title="Copa Nacional & Seleção Brasileira"
                className={`nss-btn relative flex h-10 items-center gap-1.5 rounded px-3.5 text-sm font-extrabold text-[#1f2937] ${
                  activeTab === 'copa' ? 'nss-btn-active' : ''
                }`}
              >
                <Flag className="h-4 w-4 text-[#15803d]" />
                <span className="hidden sm:inline">Copa</span>
                {cupAlertsCount > 0 && (
                  <span className="inline-flex h-5 min-w-[20px] items-center justify-center rounded-full bg-[#eab308] px-1 text-[10px] font-black text-[#111827]">
                    {cupAlertsCount}
                  </span>
                )}
              </button>

              <button
                type="button"
                onClick={() => onSelectTab('habilidades')}
                title="Habilidades & Treino"
                className={`nss-btn flex h-10 items-center gap-1.5 rounded px-3.5 text-sm font-extrabold text-[#1f2937] ${
                  activeTab === 'habilidades' ? 'nss-btn-active' : ''
                }`}
              >
                <Zap className="h-4 w-4 text-[#2563eb]" />
                <span className="hidden sm:inline">Treino</span>
              </button>

              <button
                type="button"
                onClick={() => onSelectTab('relacoes')}
                title="Relacionamentos (Técnico, Elenco, Torcida, Parceiro, Patrocinador)"
                className={`nss-btn flex h-10 items-center gap-1.5 rounded px-3.5 text-sm font-extrabold text-[#1f2937] ${
                  activeTab === 'relacoes' ? 'nss-btn-active' : ''
                }`}
              >
                <Users className="h-4 w-4 text-[#9333ea]" />
                <span className="hidden sm:inline">Relações</span>
              </button>

              <button
                type="button"
                onClick={() => onSelectTab('loja')}
                title="Loja de Estilo de Vida & Chuteiras"
                className={`nss-btn flex h-10 items-center gap-1.5 rounded px-3.5 text-sm font-extrabold text-[#1f2937] ${
                  activeTab === 'loja' ? 'nss-btn-active' : ''
                }`}
              >
                <ShoppingBag className="h-4 w-4 text-[#ea580c]" />
                <span className="hidden sm:inline">Loja</span>
              </button>

              <button
                type="button"
                onClick={() => onSelectTab('mercado')}
                title="Mercado de Transferências, Empresários & Contratos"
                className={`nss-btn relative flex h-10 items-center gap-1.5 rounded px-3.5 text-sm font-extrabold text-[#1f2937] ${
                  activeTab === 'mercado' ? 'nss-btn-active' : ''
                }`}
              >
                <Briefcase className="h-4 w-4 text-[#0284c7]" />
                <span className="hidden sm:inline">Mercado</span>
                {marketOffersCount > 0 && (
                  <span className="inline-flex h-5 min-w-[20px] items-center justify-center rounded-full bg-[#16a34a] px-1 text-[10px] font-black text-white">
                    {marketOffersCount}
                  </span>
                )}
              </button>
            </>
          )}
        </div>

        <div className="flex items-center gap-2.5">
          <div className="nss-dark-bar hidden rounded px-3.5 py-1 text-center leading-tight text-white md:block">
            <p className="text-[11px] text-slate-300">Próximo passo</p>
            <p className="text-sm font-bold">{nextStepLabel}</p>
          </div>

          <button
            type="button"
            onClick={onPlayAction}
            className="nss-btn nss-btn-active flex h-10 items-center gap-2 rounded px-5 text-base font-black tracking-wide text-[#0f2910]"
          >
            <Award className="h-5 w-5 text-[#16a34a]" />
            <span>{playButtonLabel}</span>
            <ArrowRight className="h-5 w-5 stroke-[3] text-[#16a34a]" />
          </button>
        </div>
      </footer>
    </div>
  );
}
