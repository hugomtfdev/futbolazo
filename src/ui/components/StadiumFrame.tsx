import { type ReactNode } from 'react';
import {
  ArrowRight,
  Award,
  Home,
  HelpCircle,
  ShoppingBag,
  Trophy,
  Users,
  Zap,
} from 'lucide-react';

export type MenuTabId = 'perfil' | 'liga' | 'habilidades' | 'relacoes' | 'loja';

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
  hideNavigation?: boolean;
  children: ReactNode;
}

/**
 * Moldura aérea fixa de estádio (assinatura visual dos menus do New Star Soccer 5 PC):
 * arquibancadas com assentos laranja/terracota e concreto cinza envolvendo a janela principal.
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
  hideNavigation = false,
  children,
}: StadiumFrameProps) {
  return (
    <div className="relative flex min-h-screen w-full items-center justify-center overflow-hidden bg-[#555e69] p-4 sm:p-8">
      {/* Anel externo do estádio visto de cima */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden">
        {/* Concreto base com gradiente radial de profundidade */}
        <div
          className="absolute inset-0"
          style={{
            background:
              'radial-gradient(ellipse at center, #7b848f 0%, #616a75 58%, #3c434c 100%)',
          }}
        />

        {/* Arquibancada Superior */}
        <div className="stadium-seats-h absolute inset-x-[12%] top-0 h-[18%] border-b-4 border-[#9aa2ad] opacity-90" />
        {/* Corredores de concreto superior */}
        <div className="absolute top-0 left-[29%] h-[18%] w-7 bg-[#9aa2ad]/90" />
        <div className="absolute top-0 right-[29%] h-[18%] w-7 bg-[#9aa2ad]/90" />

        {/* Arquibancada Inferior */}
        <div className="stadium-seats-h absolute inset-x-[12%] bottom-0 h-[18%] border-t-4 border-[#9aa2ad] opacity-90" />
        <div className="absolute bottom-0 left-[29%] h-[18%] w-7 bg-[#9aa2ad]/90" />
        <div className="absolute right-[29%] bottom-0 h-[18%] w-7 bg-[#9aa2ad]/90" />

        {/* Arquibancada Esquerda */}
        <div className="stadium-seats-v absolute inset-y-[14%] left-0 w-[18%] border-r-4 border-[#9aa2ad] opacity-90" />
        {/* Arquibancada Direita */}
        <div className="stadium-seats-v absolute inset-y-[14%] right-0 w-[18%] border-l-4 border-[#9aa2ad] opacity-90" />

        {/* Cobertura / telhado cinza nas bordas extremas */}
        <div className="absolute inset-0 shadow-[inset_0_0_90px_rgba(15,20,28,0.72)]" />
      </div>

      {/* Janela Central do Jogo (Moldura de Concreto + Tela Principal) */}
      <div className="relative z-10 w-full max-w-[820px] border-[8px] border-[#8b939e] bg-[#cfd5dd] shadow-[0_18px_48px_rgba(0,0,0,0.65)] ring-2 ring-[#454d57]">
        <div className="nss-sky-bg relative flex min-h-[540px] flex-col justify-between overflow-hidden">
          {/* Nuvens suaves + Grama na base + Bola clássica à esquerda (igual prints 1, 7, 14!) */}
          <div className="pointer-events-none absolute inset-x-0 bottom-11 z-0">
            {/* Nuvens */}
            <div className="mb-1 flex justify-between px-10 opacity-85">
              <div className="h-5 w-24 rounded-full bg-white/80 blur-[1px]" />
              <div className="h-6 w-32 rounded-full bg-white/85 blur-[1px]" />
            </div>
            {/* Bola estilizada apoiada na grama à esquerda */}
            <svg
              viewBox="0 0 100 100"
              className="absolute bottom-2 left-6 h-28 w-28 drop-shadow-[0_6px_8px_rgba(0,0,0,0.35)]"
              aria-hidden="true"
            >
              <defs>
                <radialGradient id="ballGrad" cx="35%" cy="30%" r="68%">
                  <stop offset="0%" stopColor="#ffffff" />
                  <stop offset="72%" stopColor="#e5e7eb" />
                  <stop offset="100%" stopColor="#9ca3af" />
                </radialGradient>
              </defs>
              <circle cx="50" cy="50" r="46" fill="url(#ballGrad)" stroke="#4b5563" strokeWidth="1.5" />
              <polygon points="50,31 64,41 59,57 41,57 36,41" fill="#18181b" />
              <polygon points="50,4 61,13 50,21 39,13" fill="#18181b" />
              <polygon points="88,36 78,43 81,56 94,51" fill="#18181b" />
              <polygon points="12,36 22,43 19,56 6,51" fill="#18181b" />
              <polygon points="32,87 42,76 58,76 68,87 50,95" fill="#18181b" />
            </svg>
            {/* Faixa de grama verde brilhante */}
            <div
              className="h-8 w-full"
              style={{
                background:
                  'linear-gradient(180deg, #32d615 0%, #1ea60b 55%, #158007 100%)',
                borderTop: '2px solid #59f53d',
              }}
            />
          </div>

          {/* Barra Superior Glossy (NSS 5 Header) */}
          <header className="nss-silver-bar relative z-10 flex flex-wrap items-center justify-between gap-2 px-3 py-2">
            <div className="flex items-center gap-2">
              <div className="nss-dark-bar rounded px-3 py-1 text-sm font-black tracking-wider text-white">
                FUTBOLAZO
              </div>
              <div className="nss-dark-bar rounded px-4 py-1 text-sm font-bold text-white">
                {playerHeaderLabel}
              </div>
            </div>

            <div className="flex items-center gap-2">
              <div className="nss-dark-bar rounded px-3 py-0.5 text-center leading-tight text-white">
                <p className="text-[10px] text-slate-300">Banco</p>
                <p className="text-xs font-extrabold text-[#fef08a]">{bankLabel}</p>
              </div>
              <div className="nss-dark-bar w-24 rounded px-2 py-1 text-center text-white">
                <p className="text-[9px] leading-none text-slate-200">Energia</p>
                <div className="mt-0.5 h-3 w-full overflow-hidden rounded-sm border border-[#1c2228] bg-[#2a313a]">
                  <div
                    className="nss-green-fill flex h-full items-center justify-center text-[9px] font-black text-[#082406]"
                    style={{ width: `${Math.max(0, Math.min(100, energyPct))}%` }}
                  >
                    {Math.round(energyPct)}%
                  </div>
                </div>
              </div>
              <span
                title={`Futbolazo v${version} — Sprint 3`}
                className="nss-btn flex h-7 items-center gap-1 rounded px-2 text-xs font-bold text-[#1f2937]"
              >
                <HelpCircle className="h-3.5 w-3.5 text-[#16a34a]" />
                v{version}
              </span>
            </div>
          </header>

          {/* Conteúdo Principal da Tela */}
          <main className="relative z-10 flex-1 px-4 py-3">{children}</main>

          {/* Dock Inferior Padrão (Navegação + Botão Verde Avançar/Jogar) */}
          <footer className="nss-silver-bar relative z-10 flex flex-wrap items-center justify-between gap-2 px-3 py-2">
            <div className="flex items-center gap-1.5">
              <div className="nss-dark-bar rounded px-2.5 py-1 text-center leading-tight text-white">
                <p className="text-[10px] font-bold">{seasonLabel}</p>
                <p className="text-[10px] text-slate-200">{roundLabel}</p>
              </div>

              {!hideNavigation && (
                <>
                  <button
                    type="button"
                    onClick={() => onSelectTab('perfil')}
                    title="Perfil do Jogador"
                    className={`nss-btn flex h-9 items-center gap-1 rounded px-2.5 text-xs font-extrabold text-[#1f2937] ${
                      activeTab === 'perfil' ? 'nss-btn-active' : ''
                    }`}
                  >
                    <Home className="h-4 w-4 text-[#16a34a]" />
                    <span className="hidden sm:inline">Perfil</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => onSelectTab('liga')}
                    title="Série D — Liga Brasileira Fictícia"
                    className={`nss-btn flex h-9 items-center gap-1 rounded px-2.5 text-xs font-extrabold text-[#1f2937] ${
                      activeTab === 'liga' ? 'nss-btn-active' : ''
                    }`}
                  >
                    <Trophy className="h-4 w-4 text-[#d97706]" />
                    <span className="hidden sm:inline">Ligas</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => onSelectTab('habilidades')}
                    title="Habilidades & Treino"
                    className={`nss-btn flex h-9 items-center gap-1 rounded px-2.5 text-xs font-extrabold text-[#1f2937] ${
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
                    className={`nss-btn flex h-9 items-center gap-1 rounded px-2.5 text-xs font-extrabold text-[#1f2937] ${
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
                    className={`nss-btn flex h-9 items-center gap-1 rounded px-2.5 text-xs font-extrabold text-[#1f2937] ${
                      activeTab === 'loja' ? 'nss-btn-active' : ''
                    }`}
                  >
                    <ShoppingBag className="h-4 w-4 text-[#ea580c]" />
                    <span className="hidden sm:inline">Loja</span>
                  </button>
                </>
              )}
            </div>

            <div className="flex items-center gap-2">
              <div className="nss-dark-bar hidden rounded px-3 py-1 text-center leading-tight text-white md:block">
                <p className="text-[10px] text-slate-300">Próximo passo</p>
                <p className="text-xs font-bold">{nextStepLabel}</p>
              </div>

              <button
                type="button"
                onClick={onPlayAction}
                className="nss-btn nss-btn-active flex h-9 items-center gap-1.5 rounded px-4 text-sm font-black tracking-wide text-[#0f2910]"
              >
                <Award className="h-4 w-4 text-[#16a34a]" />
                <span>{playButtonLabel}</span>
                <ArrowRight className="h-4 w-4 stroke-[3] text-[#16a34a]" />
              </button>
            </div>
          </footer>
        </div>
      </div>
    </div>
  );
}
