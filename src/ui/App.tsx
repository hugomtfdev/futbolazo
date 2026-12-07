import { Trophy, Play, BookOpen, Cpu, Flag } from 'lucide-react';
import { useGameStore } from '@/store/gameStore';
import { SERIES_D_PREVIEW_CLUBS } from '@/data/brazilianLeague';
import { TrainingArenaScreen } from '@/ui/screens/TrainingArenaScreen';

export function App() {
  const { version, activeScreen, setActiveScreen } = useGameStore();

  if (activeScreen === 'sprint1_arena') {
    return <TrainingArenaScreen onExit={() => setActiveScreen('home')} />;
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-950 via-emerald-950/30 to-slate-950 text-slate-100">
      <div className="mx-auto flex max-w-5xl flex-col gap-8 px-6 py-12">
        <header className="flex flex-wrap items-center justify-between gap-4 border-b border-emerald-500/20 pb-6">
          <div className="flex items-center gap-3">
            <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-emerald-500/15 ring-1 ring-emerald-400/40">
              <Trophy className="h-6 w-6 text-emerald-400" />
            </div>
            <div>
              <h1 className="text-3xl font-black tracking-tight text-white">
                FUTBOLAZO
              </h1>
              <p className="text-sm text-emerald-300/80">
                Carreira de Futebol 2D em Tempo Real • Futebol Brasileiro Fictício
              </p>
            </div>
          </div>

          <span className="rounded-full bg-emerald-500/15 px-3 py-1 text-xs font-semibold text-emerald-300 ring-1 ring-emerald-400/30">
            v{version} • Sprint 1 Jogável
          </span>
        </header>

        <section className="rounded-2xl border border-emerald-500/40 bg-gradient-to-r from-emerald-950/60 via-slate-900/90 to-slate-900/80 p-6 shadow-xl">
          <div className="flex flex-wrap items-center justify-between gap-5">
            <div className="max-w-xl">
              <span className="inline-block rounded-md bg-emerald-500/20 px-2 py-0.5 text-xs font-bold tracking-wide text-emerald-300 uppercase">
                Sprint 1 — O &quot;Brinquedo&quot; da Bola
              </span>
              <h2 className="mt-2 text-2xl font-black text-white">
                Arena de Treino 2D em Tempo Real
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-slate-300">
                Entre em campo agora para testar movimentação, sprint com stamina,
                condução de bola, passes rasteiros, chutes com força/altura e{' '}
                <strong className="text-amber-300">efeito de curva (Magnus)</strong>{' '}
                contra o goleiro nos modos Livre, Falta com Barreira e Pênalti.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setActiveScreen('sprint1_arena')}
              className="inline-flex cursor-pointer items-center gap-2.5 rounded-xl bg-emerald-500 px-6 py-3.5 text-base font-black text-slate-950 shadow-lg shadow-emerald-500/20 transition hover:bg-emerald-400 active:scale-[0.98]"
            >
              <Play className="h-5 w-5 fill-current" />
              Entrar na Arena de Treino
            </button>
          </div>
        </section>

        <section className="grid gap-4 md:grid-cols-3">
          <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-5">
            <div className="mb-3 flex items-center gap-2 text-emerald-400">
              <Cpu className="h-5 w-5" />
              <h2 className="font-bold text-white">Física 2.5D + 60 FPS</h2>
            </div>
            <p className="text-sm leading-relaxed text-slate-300">
              Loop de tempo fixo no Canvas 2D com gravidade, quique na grama, atrito,
              curva lateral, colisão nas traves e rede reativa.
            </p>
          </div>

          <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-5">
            <div className="mb-3 flex items-center gap-2 text-amber-400">
              <Flag className="h-5 w-5" />
              <h2 className="font-bold text-white">Liga Brasileira Fictícia</h2>
            </div>
            <p className="text-sm leading-relaxed text-slate-300">
              Base pronta para a escalada da Série D à elite, com clubes regionais,
              tabelas, contratos e imprensa na Sprint 3.
            </p>
          </div>

          <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-5">
            <div className="mb-3 flex items-center gap-2 text-sky-400">
              <BookOpen className="h-5 w-5" />
              <h2 className="font-bold text-white">Documentação Viva</h2>
            </div>
            <p className="text-sm leading-relaxed text-slate-300">
              GDD, Arquitetura, Roadmap, Balanceamento e Devlog sempre atualizados em{' '}
              <code className="rounded bg-slate-800 px-1.5 py-0.5 text-xs text-emerald-300">
                docs/
              </code>
              .
            </p>
          </div>
        </section>

        <section className="rounded-2xl border border-slate-800 bg-slate-900/60 p-6">
          <div className="mb-4 flex items-center justify-between">
            <h3 className="text-lg font-bold text-white">
              Prévia de Clubes — Série D (Semente)
            </h3>
            <span className="text-xs text-slate-400">
              4 de 16 clubes cadastrados • Expansão na Sprint 3
            </span>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {SERIES_D_PREVIEW_CLUBS.map((club) => (
              <div
                key={club.id}
                className="flex items-center gap-3 rounded-xl border border-slate-800 bg-slate-950/70 p-3"
              >
                <div
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-xs font-black shadow-inner"
                  style={{
                    backgroundColor: club.primaryColor,
                    color: club.secondaryColor,
                  }}
                >
                  {club.shortName}
                </div>
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-white">
                    {club.name}
                  </p>
                  <p className="text-xs text-slate-400">
                    {club.city} - {club.state} • OVR {club.overall}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
