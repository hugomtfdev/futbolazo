import { create } from 'zustand';
import {
  buyRecoverySession,
  completeCareerMatch,
  createCareer,
  trainPlayerSkill,
  type CareerMatchOutcomeInput,
  type CareerState,
  type PlayerAppearance,
  type PlayerPosition,
  type SkillKey,
} from '@/simulation/career';

import { type BallStyleId } from '@/engine/renderer/arenaRenderer';

export type ScreenId =
  | 'home'
  | 'create_player'
  | 'sprint1_arena'
  | 'sprint2_match'
  | 'career_match';

const CAREER_STORAGE_KEY = 'futbolazo_career_v1';
const BALL_STYLE_STORAGE_KEY = 'futbolazo_ball_style_v1';

function loadSavedBallStyle(): BallStyleId {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return 'classic_br';
    const raw = window.localStorage.getItem(BALL_STYLE_STORAGE_KEY);
    if (raw === 'classic_br' || raw === 'neon_pro' || raw === 'copa_gold' || raw === 'retro_orange') {
      return raw;
    }
    return 'classic_br';
  } catch {
    return 'classic_br';
  }
}

function loadSavedCareer(): CareerState | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    const raw = window.localStorage.getItem(CAREER_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CareerState;
    if (!parsed?.player?.name || !parsed?.season?.fixtures?.length) return null;
    return parsed;
  } catch {
    return null;
  }
}

function persistCareer(career: CareerState | null): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    if (!career) {
      window.localStorage.removeItem(CAREER_STORAGE_KEY);
    } else {
      window.localStorage.setItem(CAREER_STORAGE_KEY, JSON.stringify(career));
    }
  } catch {
    // Silencioso em ambientes restritos de storage
  }
}

interface GameStoreState {
  version: string;
  activeScreen: ScreenId;
  career: CareerState | null;
  ballStyle: BallStyleId;
  setActiveScreen: (screen: ScreenId) => void;
  setBallStyle: (style: BallStyleId) => void;
  startNewCareer: (input: {
    name: string;
    position: PlayerPosition;
    clubId: string;
    appearance: PlayerAppearance;
  }) => void;
  resetCareer: () => void;
  trainSkill: (skill: SkillKey) => {
    trained: boolean;
    gain: number;
    reason?: string;
  };
  recoverEnergy: () => { ok: boolean; reason?: string };
  finishCareerMatch: (outcome: CareerMatchOutcomeInput) => void;
}

const initialCareer = loadSavedCareer();

export const useGameStore = create<GameStoreState>((set, get) => ({
  version: '0.5.0',
  activeScreen: initialCareer ? 'home' : 'create_player',
  career: initialCareer,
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
  startNewCareer: (input) => {
    const career = createCareer({
      ...input,
      seed: Date.now() % 100_000,
    });
    persistCareer(career);
    set({ career, activeScreen: 'home' });
  },
  resetCareer: () => {
    persistCareer(null);
    set({ career: null, activeScreen: 'create_player' });
  },
  trainSkill: (skill) => {
    const current = get().career;
    if (!current) {
      return { trained: false, gain: 0, reason: 'Nenhuma carreira ativa.' };
    }
    const res = trainPlayerSkill(current, skill);
    if (res.trained) {
      persistCareer(res.career);
      set({ career: res.career });
    }
    return { trained: res.trained, gain: res.gain, reason: res.reason };
  },
  recoverEnergy: () => {
    const current = get().career;
    if (!current) return { ok: false, reason: 'Nenhuma carreira ativa.' };
    const res = buyRecoverySession(current);
    if (res.ok) {
      persistCareer(res.career);
      set({ career: res.career });
    }
    return { ok: res.ok, reason: res.reason };
  },
  finishCareerMatch: (outcome) => {
    const current = get().career;
    if (!current) {
      set({ activeScreen: 'home' });
      return;
    }
    const updated = completeCareerMatch(current, outcome);
    persistCareer(updated);
    set({ career: updated, activeScreen: 'home' });
  },
}));
