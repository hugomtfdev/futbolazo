import { useEffect, useRef } from 'react';
import { useGameStore } from '@/store/gameStore';
import { SERIES_D_PREVIEW_CLUBS } from '@/data/brazilianLeague';
import { TrainingArenaScreen } from '@/ui/screens/TrainingArenaScreen';
import {
  getBallSprite,
  getPlayerSprite,
  KIT_GOALKEEPER,
  KIT_PLAYER_TRAINING,
} from '@/engine/renderer/pixelSprites';

function PixelHeroPreview() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    const draw = (t: number) => {
      ctx.imageSmoothingEnabled = false;
      // Gramado 16-bit de fundo (resolução virtual 96x54)
      ctx.fillStyle = '#4ea832';
      ctx.fillRect(0, 0, 96, 54);
      ctx.fillStyle = '#409429';
      ctx.fillRect(0, 0, 96, 18);
      ctx.fillRect(0, 36, 96, 18);

      // Linha de fundo + área
      ctx.fillStyle = '#f4f4e8';
      ctx.fillRect(6, 12, 84, 2);
      ctx.fillRect(24, 12, 2, 22);
      ctx.fillRect(70, 12, 2, 22);
      ctx.fillRect(24, 34, 48, 2);

      // Mini trave no topo
      ctx.fillStyle = '#181425';
      ctx.fillRect(34, 4, 28, 9);
      ctx.fillStyle = '#f4f4e8';
      ctx.fillRect(35, 5, 26, 2);
      ctx.fillRect(35, 5, 2, 8);
      ctx.fillRect(59, 5, 2, 8);

      // Goleiro pixelado
      const gkFrame = (Math.floor(t / 350) % 2 === 0 ? 0 : 1) as 0 | 1;
      const gkSprite = getPlayerSprite(KIT_GOALKEEPER, 'down', gkFrame);
      ctx.drawImage(gkSprite, 41 + Math.round(Math.sin(t / 450) * 6), 8);

      // Atacante correndo para cima com a bola
      const runFrame = ((Math.floor(t / 180) % 2) + 1) as 1 | 2;
      const pSprite = getPlayerSprite(KIT_PLAYER_TRAINING, 'up', runFrame);
      ctx.drawImage(pSprite, 41, 30);

      // Bola girando à frente do pé
      const bSprite = getBallSprite(t / 120);
      ctx.drawImage(bSprite, 45, 24);

      rafId = requestAnimationFrame(draw);
    };

    rafId = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(rafId);
  }, []);

  return (
    <canvas
      ref={canvasRef}
      width={96}
      height={54}
      className="pixel-canvas pixel-panel-sm h-[162px] w-[288px] shrink-0 bg-[#4ea832]"
    />
  );
}

export function App() {
  const { version, activeScreen, setActiveScreen } = useGameStore();

  if (activeScreen === 'sprint1_arena') {
    return <TrainingArenaScreen onExit={() => setActiveScreen('home')} />;
  }

  return (
    <div className="pitch-bg-stripes relative min-h-screen overflow-x-hidden px-4 py-8 text-[#181425]">
      {/* Linhas decorativas de gramado no fundo */}
      <div className="pointer-events-none fixed inset-6 border-4 border-[#f4f4e8]/35" />

      <div className="relative mx-auto flex max-w-4xl flex-col gap-6">
        {/* Cabeçalho Clássico de Jogo Esportivo 16-bit */}
        <header className="pixel-panel bg-[#1b2e4b] p-5 text-[#f4f4e8]">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <div className="mb-2 inline-block border-2 border-[#181425] bg-[#f7c948] px-2.5 py-1 text-[10px] font-bold tracking-wider text-[#181425]">
                EDICAO BRASILEIRA • v{version}
              </div>
              <h1
                className="font-pixel text-2xl tracking-wide text-[#f7c948] sm:text-4xl"
                style={{ textShadow: '4px 4px 0px #181425' }}
              >
                FUTBOLAZO
              </h1>
              <p className="mt-2 text-xs text-[#f4f4e8]/90 sm:text-sm">
                CARREIRA DE FUTEBOL 2D VERTICAL • PIXEL ART 16-BIT
              </p>
            </div>

            <div className="flex flex-col items-end gap-1 border-2 border-[#181425] bg-[#243c61] px-3 py-2 text-right text-[11px]">
              <span className="text-[#f7c948]">SPRINT 1.5</span>
              <span className="text-[#a7f070]">CAMPO VERTICAL + PIXEL ART</span>
            </div>
          </div>
        </header>

        {/* Bloco Principal — Jogar Agora */}
        <section className="pixel-panel bg-[#f5f0dc] p-5">
          <div className="flex flex-col items-center justify-between gap-6 md:flex-row">
            <div className="flex-1 space-y-3">
              <div className="inline-block border-2 border-[#181425] bg-[#38b764] px-2 py-0.5 text-[11px] font-bold text-[#181425]">
                ARENA DE TREINO JOGAVEL
              </div>
              <h2 className="font-pixel text-lg leading-snug text-[#181425] sm:text-xl">
                DOMINE A BOLA NO CAMPO VERTICAL
              </h2>
              <p className="text-xs leading-relaxed text-[#2c354d] sm:text-sm">
                Controle seu atleta em tempo real com visao 3/4 estilo classico de PC.
                Teste arrancadas, passes rasteiros, chutes colocados com{' '}
                <span className="bg-[#f7c948] px-1 font-bold text-[#181425]">
                  EFEITO DE CURVA
                </span>{' '}
                e cobranças de falta com barreira sob sol de domingo!
              </p>

              <div className="pt-2">
                <button
                  type="button"
                  onClick={() => setActiveScreen('sprint1_arena')}
                  className="pixel-btn font-pixel bg-[#38b764] px-6 py-4 text-xs text-[#f4f4e8] sm:text-sm"
                  style={{ textShadow: '2px 2px 0px #181425' }}
                >
                  ▶ ENTRAR EM CAMPO
                </button>
              </div>
            </div>

            <PixelHeroPreview />
          </div>
        </section>

        {/* Clubes Semente da Série D em estilo figurinha retrô */}
        <section className="pixel-panel bg-[#f5f0dc] p-5">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b-[3px] border-[#181425] pb-3">
            <h3 className="font-pixel text-xs text-[#1b2e4b] sm:text-sm">
              SERIE D — CLUBES DA LIGA FICTICIA
            </h3>
            <span className="border-2 border-[#181425] bg-[#e6dfc3] px-2 py-0.5 text-[10px] font-bold">
              CARREIRA NA SPRINT 3
            </span>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {SERIES_D_PREVIEW_CLUBS.map((club) => (
              <div
                key={club.id}
                className="pixel-panel-sm flex items-center gap-3 bg-[#fffdf5] p-2.5"
              >
                <div
                  className="font-pixel flex h-11 w-11 shrink-0 items-center justify-center border-2 border-[#181425] text-[10px]"
                  style={{
                    backgroundColor: club.primaryColor,
                    color: club.secondaryColor,
                    textShadow: '1px 1px 0 #181425',
                  }}
                >
                  {club.shortName}
                </div>
                <div className="min-w-0">
                  <p className="truncate text-xs font-bold text-[#181425]">
                    {club.name}
                  </p>
                  <p className="text-[10px] text-[#4b5563]">
                    {club.city}/{club.state}
                  </p>
                  <p className="mt-0.5 text-[10px] font-bold text-[#1e7e34]">
                    OVR {club.overall}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Rodapé informativo retrô */}
        <footer className="pixel-panel-sm flex flex-wrap items-center justify-between gap-3 bg-[#1b2e4b] px-4 py-3 text-[11px] text-[#f4f4e8]">
          <span>
            PROXIMA PARADA:{' '}
            <strong className="text-[#f7c948]">
              SPRINT 2 — PARTIDA COMPLETA COM IA E NOTA 0-10
            </strong>
          </span>
          <span className="text-[#a7f070]">WASD + MOUSE • 60 FPS</span>
        </footer>
      </div>
    </div>
  );
}
