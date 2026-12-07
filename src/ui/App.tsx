import { Trophy, Play, BookOpen, Cpu, Flag } from 'lucide-react';
import { useGameStore } from '@/store/gameStore';
import { SERIES_D_PREVIEW_CLUBS } from '@/data/brazilianLeague';

export function App() {
  const { version } = useGameStore();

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
            v{version} • Sprint 0 Concluída
          </span>
        </header>

        <section className="grid gap-4 md:grid-cols-3">
          <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-5">
            <div className="mb-3 flex items-center gap-2 text-emerald-400">
              <Cpu className="h-5 w-5" />
              <h2 className="font-bold text-white">Motor 2D Desacoplado</h2>
            </div>
            <p className="text-sm leading-relaxed text-slate-300">
              Arquitetura pronta para física 2.5D da bola (curva, altura e atrito) e
              loop 60 FPS no HTML5 Canvas sem depender do React.
            </p>
          </div>

          <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-5">
            <div className="mb-3 flex items-center gap-2 text-amber-400">
              <Flag className="h-5 w-5" />
              <h2 className="font-bold text-white">Liga Brasileira Fictícia</h2>
            </div>
            <p className="text-sm leading-relaxed text-slate-300">
              Base de dados estruturada para a escalada da Série D à elite, com clubes
              regionais, tabelas, contratos e imprensa.
            </p>
          </div>

          <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-5">
            <div className="mb-3 flex items-center gap-2 text-sky-400">
              <BookOpen className="h-5 w-5" />
              <h2 className="font-bold text-white">Documentação Viva</h2>
            </div>
            <p className="text-sm leading-relaxed text-slate-300">
              GDD, Arquitetura, Roadmap, Balanceamento e Devlog organizados em{' '}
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
              4 de 16 clubes cadastrados na fundação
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

        <footer className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-emerald-500/30 bg-emerald-950/30 p-5">
          <div>
            <p className="text-sm font-semibold text-emerald-300">
              Próxima entrega: Sprint 1 — O &quot;Brinquedo&quot; da Bola
            </p>
            <p className="text-xs text-slate-300">
              Campo 2D jogável em tempo real: movimentação WASD, condução, mira com
              mouse, força + efeito/curva e goleiro básico.
            </p>
          </div>
          <div className="inline-flex items-center gap-2 rounded-xl bg-emerald-500 px-4 py-2 text-sm font-bold text-slate-950">
            <Play className="h-4 w-4 fill-current" />
            Pronto para a Sprint 1
          </div>
        </footer>
      </div>
    </div>
  );
}
