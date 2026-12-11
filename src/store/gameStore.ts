import { create } from 'zustand';
import { type BallStyleId } from '@/engine/renderer/arenaRenderer';
import {
  acceptTransferOffer,
  buyRecoverySession,
  completeCareerMatch,
  completeCupMatch,
  completeNationalTeamMatch,
  counterTransferOffer,
  createCareer,
  equipBootsItem,
  hireAgent,
  interactWithRelationship,
  normalizeCareerState,
  purchaseStoreItem,
  rejectTransferOffer,
  requestMarketOffers,
  resolveWeeklyDilemma,
  startNextSeason,
  trainPlayerSkill,
  type CareerMatchOutcomeInput,
  type CareerState,
  type PlayerAppearance,
  type PlayerPosition,
  type SkillKey,
} from '@/simulation/career';
import {
  type AgentTierId,
  type CounterOfferTerms,
} from '@/simulation/transfers';
import { type RelationshipKey } from '@/simulation/careerLife';
import {
  parseCareerFromJson,
  SAVE_SLOT_IDS,
  serializeCareerToJson,
  summarizeSaveSlot,
  type SaveSlotId,
  type SaveSlotSummary,
} from '@/simulation/saveSystem';

export type ScreenId =
  | 'home'
  | 'create_player'
  | 'sprint1_arena'
  | 'sprint2_match'
  | 'career_match'
  | 'cup_match'
  | 'national_match';

const LEGACY_CAREER_STORAGE_KEY = 'futbolazo_career_v1';
const ACTIVE_SLOT_STORAGE_KEY = 'futbolazo_active_slot_v1';
const BALL_STYLE_STORAGE_KEY = 'futbolazo_ball_style_v1';

function slotStorageKey(slotId: SaveSlotId): string {
  return `futbolazo_career_${slotId}_v1`;
}

function loadSavedBallStyle(): BallStyleId {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return 'classic_br';
    const raw = window.localStorage.getItem(BALL_STYLE_STORAGE_KEY);
    if (
      raw === 'classic_br' ||
      raw === 'neon_pro' ||
      raw === 'copa_gold' ||
      raw === 'retro_orange'
    ) {
      return raw;
    }
    return 'classic_br';
  } catch {
    return 'classic_br';
  }
}

function loadActiveSlotId(): SaveSlotId {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return 'slot-1';
    const raw = window.localStorage.getItem(ACTIVE_SLOT_STORAGE_KEY);
    if (raw === 'slot-1' || raw === 'slot-2' || raw === 'slot-3') return raw;
    return 'slot-1';
  } catch {
    return 'slot-1';
  }
}

function readSlotRaw(
  slotId: SaveSlotId,
): { career: CareerState; savedAt?: string } | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    const raw = window.localStorage.getItem(slotStorageKey(slotId));
    if (!raw) return null;
    const parsed = parseCareerFromJson(raw);
    if (!parsed.ok) return null;
    return { career: parsed.career, savedAt: parsed.savedAt };
  } catch {
    return null;
  }
}

function writeSlot(slotId: SaveSlotId, career: CareerState | null): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    if (!career) {
      window.localStorage.removeItem(slotStorageKey(slotId));
    } else {
      window.localStorage.setItem(
        slotStorageKey(slotId),
        serializeCareerToJson(career),
      );
    }
  } catch {
    // Silencioso em ambientes restritos de storage
  }
}

function migrateLegacySaveIfNeeded(): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    const legacy = window.localStorage.getItem(LEGACY_CAREER_STORAGE_KEY);
    if (!legacy) return;
    if (!window.localStorage.getItem(slotStorageKey('slot-1'))) {
      const parsed = parseCareerFromJson(legacy);
      if (parsed.ok) {
        writeSlot('slot-1', parsed.career);
      }
    }
    window.localStorage.removeItem(LEGACY_CAREER_STORAGE_KEY);
  } catch {
    // ignore
  }
}

function buildAllSlotSummaries(): SaveSlotSummary[] {
  return SAVE_SLOT_IDS.map((slotId) => {
    const entry = readSlotRaw(slotId);
    return summarizeSaveSlot(slotId, entry?.career ?? null, entry?.savedAt);
  });
}

migrateLegacySaveIfNeeded();
const initialSlotId = loadActiveSlotId();
const initialSlotEntry =
  readSlotRaw(initialSlotId) ?? readSlotRaw('slot-1') ?? null;

interface GameStoreState {
  version: string;
  activeScreen: ScreenId;
  activeSlotId: SaveSlotId;
  career: CareerState | null;
  saveSlots: SaveSlotSummary[];
  ballStyle: BallStyleId;
  setActiveScreen: (screen: ScreenId) => void;
  setBallStyle: (style: BallStyleId) => void;
  startNewCareer: (
    input: {
      name: string;
      position: PlayerPosition;
      clubId: string;
      appearance: PlayerAppearance;
    },
    targetSlotId?: SaveSlotId,
  ) => void;
  resetCareer: () => void;
  saveToSlot: (slotId: SaveSlotId) => void;
  loadFromSlot: (slotId: SaveSlotId) => boolean;
  deleteSlot: (slotId: SaveSlotId) => void;
  exportCareerJson: () => string | null;
  importCareerJson: (
    rawText: string,
    targetSlotId?: SaveSlotId,
  ) => { ok: boolean; error?: string };
  trainSkill: (skill: SkillKey) => {
    trained: boolean;
    gain: number;
    reason?: string;
  };
  recoverEnergy: () => { ok: boolean; reason?: string };
  interactRelationship: (
    key: RelationshipKey,
  ) => { ok: boolean; delta: number; reason?: string };
  buyStoreItem: (itemId: string) => { ok: boolean; reason?: string };
  equipBoots: (bootsId: string) => { ok: boolean; reason?: string };
  answerDilemma: (
    choiceId: string,
  ) => { ok: boolean; outcomeText?: string; reason?: string };
  finishCareerMatch: (outcome: CareerMatchOutcomeInput) => void;
  finishCupMatch: (outcome: CareerMatchOutcomeInput) => string;
  finishNationalMatch: (outcome: CareerMatchOutcomeInput) => string;
  advanceNextSeason: () => void;
  hireAgentAction: (agentId: AgentTierId) => { ok: boolean; reason?: string };
  scoutMarket: () => { ok: boolean; count: number; reason?: string };
  counterOffer: (
    offerId: string,
    terms: CounterOfferTerms,
  ) => {
    ok: boolean;
    outcome?: 'accepted_terms' | 'countered' | 'withdrawn';
    message?: string;
  };
  acceptOffer: (offerId: string) => { ok: boolean; message?: string };
  rejectOffer: (offerId: string) => void;
}

export const useGameStore = create<GameStoreState>((set, get) => {
  const commitCareer = (
    nextCareer: CareerState,
    slotOverride?: SaveSlotId,
  ): void => {
    const slotId = slotOverride ?? get().activeSlotId;
    const normalized = normalizeCareerState(nextCareer);
    writeSlot(slotId, normalized);
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.setItem(ACTIVE_SLOT_STORAGE_KEY, slotId);
      }
    } catch {
      // ignore
    }
    set({
      activeSlotId: slotId,
      career: normalized,
      saveSlots: buildAllSlotSummaries(),
    });
  };

  return {
    version: '0.7.0',
    activeScreen: initialSlotEntry ? 'home' : 'create_player',
    activeSlotId: initialSlotId,
    career: initialSlotEntry?.career ?? null,
    saveSlots: buildAllSlotSummaries(),
    ballStyle: loadSavedBallStyle(),
    setActiveScreen: (screen) => set({ activeScreen: screen }),
    setBallStyle: (style) => {
      try {
        if (typeof window !== 'undefined' && window.localStorage) {
          window.localStorage.setItem(BALL_STYLE_STORAGE_KEY, style);
        }
      } catch {
        // ignore
      }
      set({ ballStyle: style });
    },
    startNewCareer: (input, targetSlotId) => {
      const slotId = targetSlotId ?? get().activeSlotId;
      const career = createCareer({
        ...input,
        seed: Date.now() % 100_000,
      });
      commitCareer(career, slotId);
      set({ activeScreen: 'home' });
    },
    resetCareer: () => {
      set({ activeScreen: 'create_player' });
    },
    saveToSlot: (slotId) => {
      const current = get().career;
      if (!current) return;
      commitCareer(current, slotId);
    },
    loadFromSlot: (slotId) => {
      const entry = readSlotRaw(slotId);
      if (!entry) return false;
      try {
        if (typeof window !== 'undefined' && window.localStorage) {
          window.localStorage.setItem(ACTIVE_SLOT_STORAGE_KEY, slotId);
        }
      } catch {
        // ignore
      }
      set({
        activeSlotId: slotId,
        career: entry.career,
        saveSlots: buildAllSlotSummaries(),
        activeScreen: 'home',
      });
      return true;
    },
    deleteSlot: (slotId) => {
      writeSlot(slotId, null);
      const isCurrent = get().activeSlotId === slotId;
      set({
        saveSlots: buildAllSlotSummaries(),
        ...(isCurrent ? { career: null, activeScreen: 'create_player' as ScreenId } : {}),
      });
    },
    exportCareerJson: () => {
      const current = get().career;
      if (!current) return null;
      return serializeCareerToJson(current);
    },
    importCareerJson: (rawText, targetSlotId) => {
      const parsed = parseCareerFromJson(rawText);
      if (!parsed.ok) return { ok: false, error: parsed.error };
      const slotId = targetSlotId ?? get().activeSlotId;
      commitCareer(parsed.career, slotId);
      set({ activeScreen: 'home' });
      return { ok: true };
    },
    trainSkill: (skill) => {
      const current = get().career;
      if (!current) {
        return { trained: false, gain: 0, reason: 'Nenhuma carreira ativa.' };
      }
      const res = trainPlayerSkill(current, skill);
      if (res.trained) {
        commitCareer(res.career);
      }
      return { trained: res.trained, gain: res.gain, reason: res.reason };
    },
    recoverEnergy: () => {
      const current = get().career;
      if (!current) return { ok: false, reason: 'Nenhuma carreira ativa.' };
      const res = buyRecoverySession(current);
      if (res.ok) {
        commitCareer(res.career);
      }
      return { ok: res.ok, reason: res.reason };
    },
    interactRelationship: (key) => {
      const current = get().career;
      if (!current) return { ok: false, delta: 0, reason: 'Nenhuma carreira ativa.' };
      const res = interactWithRelationship(current, key);
      if (res.ok) {
        commitCareer(res.career);
      }
      return { ok: res.ok, delta: res.delta, reason: res.reason };
    },
    buyStoreItem: (itemId) => {
      const current = get().career;
      if (!current) return { ok: false, reason: 'Nenhuma carreira ativa.' };
      const res = purchaseStoreItem(current, itemId);
      if (res.ok) {
        commitCareer(res.career);
      }
      return { ok: res.ok, reason: res.reason };
    },
    equipBoots: (bootsId) => {
      const current = get().career;
      if (!current) return { ok: false, reason: 'Nenhuma carreira ativa.' };
      const res = equipBootsItem(current, bootsId);
      if (res.ok) {
        commitCareer(res.career);
      }
      return { ok: res.ok, reason: res.reason };
    },
    answerDilemma: (choiceId) => {
      const current = get().career;
      if (!current) return { ok: false, reason: 'Nenhuma carreira ativa.' };
      const res = resolveWeeklyDilemma(current, choiceId);
      if (res.ok) {
        commitCareer(res.career);
      }
      return { ok: res.ok, outcomeText: res.outcomeText, reason: res.reason };
    },
    finishCareerMatch: (outcome) => {
      const current = get().career;
      if (!current) {
        set({ activeScreen: 'home' });
        return;
      }
      const updated = completeCareerMatch(current, outcome);
      commitCareer(updated);
      set({ activeScreen: 'home' });
    },
    finishCupMatch: (outcome) => {
      const current = get().career;
      if (!current) {
        set({ activeScreen: 'home' });
        return '';
      }
      const res = completeCupMatch(current, outcome);
      commitCareer(res.career);
      set({ activeScreen: 'home' });
      return res.summaryMessage;
    },
    finishNationalMatch: (outcome) => {
      const current = get().career;
      if (!current) {
        set({ activeScreen: 'home' });
        return '';
      }
      const res = completeNationalTeamMatch(current, outcome);
      commitCareer(res.career);
      set({ activeScreen: 'home' });
      return res.summaryMessage;
    },
    advanceNextSeason: () => {
      const current = get().career;
      if (!current) return;
      const updated = startNextSeason(current);
      commitCareer(updated);
      set({ activeScreen: 'home' });
    },
    hireAgentAction: (agentId) => {
      const current = get().career;
      if (!current) return { ok: false, reason: 'Nenhuma carreira ativa.' };
      const res = hireAgent(current, agentId);
      if (res.ok) {
        commitCareer(res.career);
      }
      return { ok: res.ok, reason: res.reason };
    },
    scoutMarket: () => {
      const current = get().career;
      if (!current) return { ok: false, count: 0, reason: 'Nenhuma carreira ativa.' };
      const res = requestMarketOffers(current);
      if (res.ok) {
        commitCareer(res.career);
      }
      return { ok: res.ok, count: res.count, reason: res.reason };
    },
    counterOffer: (offerId, terms) => {
      const current = get().career;
      if (!current) return { ok: false, message: 'Nenhuma carreira ativa.' };
      const res = counterTransferOffer(current, offerId, terms);
      if (res.ok) {
        commitCareer(res.career);
      }
      return { ok: res.ok, outcome: res.outcome, message: res.message };
    },
    acceptOffer: (offerId) => {
      const current = get().career;
      if (!current) return { ok: false, message: 'Nenhuma carreira ativa.' };
      const res = acceptTransferOffer(current, offerId);
      if (res.ok) {
        commitCareer(res.career);
      }
      return { ok: res.ok, message: res.message };
    },
    rejectOffer: (offerId) => {
      const current = get().career;
      if (!current) return;
      commitCareer(rejectTransferOffer(current, offerId));
    },
  };
});
