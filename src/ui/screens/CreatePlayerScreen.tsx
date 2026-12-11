import { useState } from 'react';
import { SERIES_D_CLUBS } from '@/data/brazilianLeague';
import {
  buildInitialSkills,
  computeOverall,
  HAIR_PRESETS,
  POSITION_LABELS,
  SKILL_LABELS,
  SKILL_ORDER,
  SKIN_PRESETS,
  type PlayerAppearance,
  type PlayerPosition,
} from '@/simulation/career';
import { StadiumFrame } from '@/ui/components/StadiumFrame';

interface CreatePlayerScreenProps {
  version: string;
  onCreate: (input: {
    name: string;
    position: PlayerPosition;
    clubId: string;
    appearance: PlayerAppearance;
  }) => void;
  onQuickMatch: () => void;
  onArena: () => void;
  onOpenSaves?: () => void;
}

const POSITIONS: PlayerPosition[] = ['ATA', 'MEI', 'VOL', 'ZAG'];

export function CreatePlayerScreen({
  version,
  onCreate,
  onQuickMatch,
  onArena,
  onOpenSaves,
}: CreatePlayerScreenProps) {
  const [name, setName] = useState('Gabriel Rocha');
  const [jerseyNumber, setJerseyNumber] = useState(9);
  const [position, setPosition] = useState<PlayerPosition>('ATA');
  const [skinIdx, setSkinIdx] = useState(1);
  const [hairIdx, setHairIdx] = useState(0);
  const [clubId, setClubId] = useState(SERIES_D_CLUBS[0].id);

  const selectedSkin = SKIN_PRESETS[skinIdx];
  const selectedHair = HAIR_PRESETS[hairIdx];
  const selectedClub =
    SERIES_D_CLUBS.find((c) => c.id === clubId) ?? SERIES_D_CLUBS[0];
  const skills = buildInitialSkills(position);
  const overall = computeOverall(skills);

  const handleConfirm = () => {
    onCreate({
      name: name.trim() || 'Promessa BR',
      position,
      clubId: selectedClub.id,
      appearance: {
        skinTone: selectedSkin.skinTone,
        skinShadow: selectedSkin.skinShadow,
        hairColor: selectedHair.color,
        jerseyNumber,
      },
    });
  };

  return (
    <StadiumFrame
      version={version}
      activeTab="perfil"
      onSelectTab={() => {}}
      onPlayAction={handleConfirm}
      playButtonLabel="ASSINAR CONTRATO"
      nextStepLabel={`Estreia no ${selectedClub.shortName}`}
      playerHeaderLabel={`${name.trim() || 'Novo Atleta'} #${jerseyNumber}`}
      bankLabel="R$ 1.500"
      energyPct={100}
      seasonLabel="16 Anos"
      roundLabel="Série D"
      hideNavigation
    >
      <div className="space-y-2.5">
        <div className="nss-silver-bar flex items-center justify-between rounded-t px-3 py-1">
          <span className="text-sm font-black tracking-wide text-[#1f2937]">
            Nova Carreira • Criação de Atleta (16 Anos)
          </span>
          <div className="flex gap-1.5">
            {onOpenSaves && (
              <button
                type="button"
                onClick={onOpenSaves}
                className="nss-btn rounded px-2 py-0.5 text-[11px] font-extrabold text-[#2563eb]"
              >
                Carregar Save
              </button>
            )}
            <button
              type="button"
              onClick={onQuickMatch}
              className="nss-btn rounded px-2 py-0.5 text-[11px] font-extrabold text-[#14532d]"
            >
              Partida Rápida
            </button>
            <button
              type="button"
              onClick={onArena}
              className="nss-btn rounded px-2 py-0.5 text-[11px] font-extrabold text-[#334155]"
            >
              Arena
            </button>
          </div>
        </div>

        <div className="grid gap-2.5 md:grid-cols-[1.1fr_1fr]">
          {/* Coluna Esquerda: Identidade, Aparência e Posição */}
          <div className="space-y-2 rounded border border-[#7c8796] bg-[#e2e8f0]/90 p-2.5">
            <div className="grid grid-cols-[1fr_76px] gap-2">
              <label className="block">
                <span className="text-[11px] font-extrabold text-[#334155]">
                  Nome do Atleta
                </span>
                <input
                  type="text"
                  maxLength={22}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="mt-0.5 w-full rounded border border-[#64748b] bg-white px-2 py-1 text-xs font-bold text-[#0f172a] focus:border-[#16a34a] focus:outline-none"
                  placeholder="Ex.: Gabriel Rocha"
                />
              </label>
              <label className="block">
                <span className="text-[11px] font-extrabold text-[#334155]">
                  Camisa #
                </span>
                <input
                  type="number"
                  min={1}
                  max={99}
                  value={jerseyNumber}
                  onChange={(e) =>
                    setJerseyNumber(
                      Math.max(1, Math.min(99, Number(e.target.value) || 9)),
                    )
                  }
                  className="mt-0.5 w-full rounded border border-[#64748b] bg-white px-2 py-1 text-center text-xs font-black text-[#0f172a] focus:border-[#16a34a] focus:outline-none"
                />
              </label>
            </div>

            {/* Posição */}
            <div>
              <span className="text-[11px] font-extrabold text-[#334155]">
                Posição Principal
              </span>
              <div className="mt-1 grid grid-cols-4 gap-1.5">
                {POSITIONS.map((pos) => (
                  <button
                    key={pos}
                    type="button"
                    onClick={() => setPosition(pos)}
                    className={`nss-btn rounded py-1 text-center text-xs font-black ${
                      position === pos
                        ? 'nss-btn-active text-[#0f2910]'
                        : 'text-[#334155]'
                    }`}
                  >
                    {pos}
                  </button>
                ))}
              </div>
              <p className="mt-0.5 text-[10px] font-semibold text-[#475569]">
                {POSITION_LABELS[position]} • OVR inicial:{' '}
                <strong className="text-[#15803d]">{overall}</strong>
              </p>
            </div>

            {/* Aparência + Prévia do Uniforme */}
            <div className="grid grid-cols-[1fr_84px] items-center gap-2 rounded border border-[#94a3b8] bg-white/80 p-2">
              <div className="space-y-1.5">
                <div>
                  <span className="text-[10px] font-extrabold text-[#475569]">
                    Tom de Pele
                  </span>
                  <div className="mt-0.5 flex gap-1.5">
                    {SKIN_PRESETS.map((skin, idx) => (
                      <button
                        key={skin.id}
                        type="button"
                        title={skin.label}
                        onClick={() => setSkinIdx(idx)}
                        className={`h-5 w-7 rounded border-2 ${
                          skinIdx === idx
                            ? 'border-[#16a34a] ring-1 ring-[#16a34a]'
                            : 'border-[#475569]/50'
                        }`}
                        style={{ backgroundColor: skin.skinTone }}
                      />
                    ))}
                  </div>
                </div>
                <div>
                  <span className="text-[10px] font-extrabold text-[#475569]">
                    Cabelo
                  </span>
                  <div className="mt-0.5 flex gap-1.5">
                    {HAIR_PRESETS.map((hair, idx) => (
                      <button
                        key={hair.id}
                        type="button"
                        title={hair.label}
                        onClick={() => setHairIdx(idx)}
                        className={`h-5 w-6 rounded border-2 ${
                          hairIdx === idx
                            ? 'border-[#16a34a] ring-1 ring-[#16a34a]'
                            : 'border-[#475569]/50'
                        }`}
                        style={{ backgroundColor: hair.color }}
                      />
                    ))}
                  </div>
                </div>
              </div>

              {/* Mini-preview do atleta com o uniforme do clube selecionado */}
              <div className="flex flex-col items-center justify-center rounded border border-[#cbd5e1] bg-[#1e293b] py-2">
                <div
                  className="h-3 w-5 rounded-t-full border border-black/30"
                  style={{ backgroundColor: selectedHair.color }}
                />
                <div
                  className="-mt-0.5 h-3.5 w-4 rounded-b-full border border-black/30"
                  style={{ backgroundColor: selectedSkin.skinTone }}
                />
                <div
                  className="mt-0.5 flex h-7 w-9 items-center justify-center rounded-sm border border-black/30 text-[10px] font-black shadow"
                  style={{
                    backgroundColor: selectedClub.primaryColor,
                    color: selectedClub.secondaryColor,
                  }}
                >
                  {jerseyNumber}
                </div>
                <div
                  className="mt-0.5 h-2.5 w-7 rounded-b-sm border border-black/30"
                  style={{ backgroundColor: selectedClub.shortsColor }}
                />
              </div>
            </div>

            {/* Atributos iniciais */}
            <div className="grid grid-cols-2 gap-x-2 gap-y-1 text-[11px]">
              {SKILL_ORDER.map((k) => (
                <div
                  key={k}
                  className="flex items-center justify-between rounded bg-white/80 px-2 py-0.5 font-bold text-[#1e293b]"
                >
                  <span className="truncate">{SKILL_LABELS[k]}</span>
                  <span className="font-black text-[#15803d]">{skills[k]}</span>
                </div>
              ))}
            </div>
          </div>

          {/* Coluna Direita: Seleção do Clube Inicial na Série D */}
          <div className="flex flex-col rounded border border-[#7c8796] bg-[#e2e8f0]/90 p-2.5">
            <div className="mb-1.5 flex items-center justify-between">
              <span className="text-[11px] font-extrabold text-[#334155]">
                Escolha seu Clube na Série D (16 clubes)
              </span>
              <span className="rounded bg-[#1e293b] px-1.5 py-0.5 text-[10px] font-black text-[#fef08a]">
                Salário R$ 450/sem
              </span>
            </div>

            <div className="grid max-h-[255px] grid-cols-2 gap-1.5 overflow-y-auto pr-1">
              {SERIES_D_CLUBS.map((club) => {
                const selected = club.id === clubId;
                return (
                  <button
                    key={club.id}
                    type="button"
                    onClick={() => setClubId(club.id)}
                    className={`flex items-center gap-1.5 rounded border px-2 py-1.5 text-left transition ${
                      selected
                        ? 'border-[#15803d] bg-[#32f028]/35 ring-1 ring-[#15803d]'
                        : 'border-[#94a3b8] bg-white/90 hover:bg-white'
                    }`}
                  >
                    <span
                      className="inline-flex h-6 w-8 shrink-0 items-center justify-center rounded border border-black/30 text-[9px] font-black"
                      style={{
                        backgroundColor: club.primaryColor,
                        color: club.secondaryColor,
                      }}
                    >
                      {club.shortName}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[11px] font-black text-[#0f172a]">
                        {club.name}
                      </p>
                      <p className="truncate text-[9px] font-semibold text-[#475569]">
                        {club.city}/{club.state} • OVR {club.overall}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </StadiumFrame>
  );
}
