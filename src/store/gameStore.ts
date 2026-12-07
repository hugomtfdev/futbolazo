import { create } from 'zustand';

export type ScreenId = 'home' | 'sprint1_arena';

interface GameStoreState {
  version: string;
  activeScreen: ScreenId;
  setActiveScreen: (screen: ScreenId) => void;
}

export const useGameStore = create<GameStoreState>((set) => ({
  version: '0.2.5',
  activeScreen: 'home',
  setActiveScreen: (screen) => set({ activeScreen: screen }),
}));
