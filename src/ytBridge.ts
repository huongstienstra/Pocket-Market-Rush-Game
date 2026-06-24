type SaveData = {
  version: number;
  cash: number;
  bestScore: number;
  upgrades: {
    cart: number;
    profit: number;
    magnet: number;
  };
};

type YtGameSdk = {
  IN_PLAYABLES_ENV?: boolean;
  game?: {
    firstFrameReady?: () => void;
    gameReady?: () => void;
    loadData?: () => Promise<string>;
    saveData?: (data: string) => Promise<void>;
  };
  engagement?: {
    sendScore?: (score: { value: number }) => Promise<void>;
  };
  system?: {
    isAudioEnabled?: () => boolean;
    onAudioEnabledChange?: (callback: (isEnabled: boolean) => void) => void;
    onPause?: (callback: () => void) => void;
    onResume?: (callback: () => void) => void;
  };
  health?: {
    logError?: () => void;
    logWarning?: () => void;
  };
};

declare global {
  interface Window {
    ytgame?: YtGameSdk;
  }
}

const LOCAL_SAVE_KEY = "pocket-market-rush-save-v1";

const isWellFormed = (value: string): boolean => {
  const maybeString = value as string & { isWellFormed?: () => boolean };
  return typeof maybeString.isWellFormed === "function" ? maybeString.isWellFormed() : true;
};

export const defaultSave: SaveData = {
  version: 1,
  cash: 0,
  bestScore: 0,
  upgrades: {
    cart: 0,
    profit: 0,
    magnet: 0
  }
};

export const ytBridge = {
  isInPlayables(): boolean {
    return Boolean(window.ytgame?.IN_PLAYABLES_ENV);
  },

  firstFrameReady(): void {
    try {
      window.ytgame?.game?.firstFrameReady?.();
    } catch {
      window.ytgame?.health?.logWarning?.();
    }
  },

  gameReady(): void {
    try {
      window.ytgame?.game?.gameReady?.();
    } catch {
      window.ytgame?.health?.logWarning?.();
    }
  },

  async loadSave(): Promise<SaveData> {
    const parse = (raw: string | null): SaveData => {
      if (!raw) return structuredClone(defaultSave);
      try {
        const parsed = JSON.parse(raw) as Partial<SaveData>;
        return {
          ...structuredClone(defaultSave),
          ...parsed,
          upgrades: {
            ...defaultSave.upgrades,
            ...parsed.upgrades
          }
        };
      } catch {
        return structuredClone(defaultSave);
      }
    };

    if (this.isInPlayables() && window.ytgame?.game?.loadData) {
      try {
        return parse(await window.ytgame.game.loadData());
      } catch {
        window.ytgame?.health?.logWarning?.();
      }
    }

    return parse(window.localStorage.getItem(LOCAL_SAVE_KEY));
  },

  async saveGame(save: SaveData): Promise<void> {
    const payload = JSON.stringify(save);
    if (!isWellFormed(payload) || payload.length > 3 * 1024 * 1024) return;

    if (this.isInPlayables() && window.ytgame?.game?.saveData) {
      try {
        await window.ytgame.game.saveData(payload);
        return;
      } catch {
        window.ytgame?.health?.logWarning?.();
      }
    }

    window.localStorage.setItem(LOCAL_SAVE_KEY, payload);
  },

  async sendScore(score: number): Promise<void> {
    const value = Math.max(0, Math.floor(score));
    if (!Number.isSafeInteger(value)) return;

    try {
      await window.ytgame?.engagement?.sendScore?.({ value });
    } catch {
      window.ytgame?.health?.logWarning?.();
    }
  },

  isAudioEnabled(): boolean {
    if (!this.isInPlayables()) return true;

    try {
      return window.ytgame?.system?.isAudioEnabled?.() ?? true;
    } catch {
      return true;
    }
  },

  onAudioChanged(callback: (isEnabled: boolean) => void): void {
    try {
      window.ytgame?.system?.onAudioEnabledChange?.(callback);
    } catch {
      window.ytgame?.health?.logWarning?.();
    }
  },

  onPause(callback: () => void): void {
    try {
      window.ytgame?.system?.onPause?.(callback);
    } catch {
      window.ytgame?.health?.logWarning?.();
    }
  },

  onResume(callback: () => void): void {
    try {
      window.ytgame?.system?.onResume?.(callback);
    } catch {
      window.ytgame?.health?.logWarning?.();
    }
  }
};

export type { SaveData };
