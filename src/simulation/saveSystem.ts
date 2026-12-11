import { ALL_CLUBS, getClubById, type LeagueDivision } from '@/data/brazilianLeague';
import {
  computeOverall,
  normalizeCareerState,
  type CareerState,
} from '@/simulation/career';

/**
 * Sprint 4.4 — Sistema Completo de Save/Load (múltiplos slots + export/import JSON).
 * Núcleo puro de serialização/validação + helpers seguros de storage.
 */

export type SaveSlotId = 'slot-1' | 'slot-2' | 'slot-3';

export const SAVE_SLOT_IDS: readonly SaveSlotId[] = [
  'slot-1',
  'slot-2',
  'slot-3',
];

export interface SaveSlotSummary {
  slotId: SaveSlotId;
  empty: boolean;
  savedAt?: string;
  playerName?: string;
  clubName?: string;
  clubShortName?: string;
  division?: LeagueDivision;
  seasonYear?: number;
  round?: number;
  overall?: number;
  money?: number;
}

export interface SerializedSaveEnvelope {
  format: 'futbolazo-save';
  version: 1;
  exportedAt: string;
  career: CareerState;
}

export function serializeCareerToJson(career: CareerState): string {
  const envelope: SerializedSaveEnvelope = {
    format: 'futbolazo-save',
    version: 1,
    exportedAt: new Date().toISOString(),
    career: normalizeCareerState(career),
  };
  return JSON.stringify(envelope, null, 2);
}

export function parseCareerFromJson(
  rawText: string,
): { ok: true; career: CareerState; savedAt?: string } | { ok: false; error: string } {
  try {
    const parsed = JSON.parse(rawText) as Partial<SerializedSaveEnvelope> & Partial<CareerState>;
    const candidate =
      parsed && parsed.format === 'futbolazo-save' && parsed.career
        ? parsed.career
        : (parsed as CareerState);

    if (
      !candidate?.player?.name ||
      !candidate?.player?.clubId ||
      !candidate?.player?.skills ||
      !candidate?.season?.fixtures ||
      !Array.isArray(candidate.season.fixtures) ||
      candidate.season.fixtures.length === 0
    ) {
      return {
        ok: false,
        error: 'Arquivo JSON inválido ou incompleto para o Futbolazo.',
      };
    }

    return {
      ok: true,
      career: normalizeCareerState(candidate),
      savedAt:
        typeof parsed?.exportedAt === 'string' ? parsed.exportedAt : undefined,
    };
  } catch {
    return { ok: false, error: 'Não foi possível ler o JSON fornecido.' };
  }
}

export function summarizeSaveSlot(
  slotId: SaveSlotId,
  career: CareerState | null,
  savedAt?: string,
): SaveSlotSummary {
  if (!career) {
    return { slotId, empty: true };
  }
  const club = getClubById(career.player.clubId, ALL_CLUBS);
  return {
    slotId,
    empty: false,
    savedAt,
    playerName: career.player.name,
    clubName: club?.name ?? career.player.clubId,
    clubShortName: club?.shortName ?? '---',
    division: career.season.division,
    seasonYear: career.season.seasonYear,
    round: career.season.currentRound,
    overall: computeOverall(career.player.skills),
    money: career.player.money,
  };
}
