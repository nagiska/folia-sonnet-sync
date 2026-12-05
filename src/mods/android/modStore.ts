import { create } from 'zustand';
import { isCapacitorAndroid } from '@/platform/runtime';
import { readStoredString, setStoredString } from '@/stores/storagePrimitives';
import { decodeAndroidLyricMod, type AndroidLyricMod } from './modPackage';

// Only validated data is persisted. Approval belongs to the exact normalized content, not just a package id.

const STORAGE_KEY = 'folia_android_lyric_mods';
const MAX_MODS = 12;
const MAX_SAVED_LENGTH = 32 * 1024;

export interface InstalledAndroidMod {
    readonly mod: AndroidLyricMod;
    readonly approvedContent: string | null;
}

export type AndroidModChange = 'installed' | 'updated' | 'unchanged' | 'enabled' | 'disabled' | 'removed'
    | 'changed' | 'limit' | 'storageError' | 'incompatible';

const contentKey = (mod: AndroidLyricMod): string => JSON.stringify(mod);

export const isAndroidModEnabled = (entry: InstalledAndroidMod): boolean => entry.approvedContent === contentKey(entry.mod);

const restoreMods = (raw: string | null): readonly InstalledAndroidMod[] => {
    if (!raw || raw.length > MAX_SAVED_LENGTH) return [];
    try {
        const decoded: unknown = JSON.parse(raw);
        if (!Array.isArray(decoded) || decoded.length > MAX_MODS) return [];
        const restored: InstalledAndroidMod[] = [];
        const ids = new Set<string>();
        for (const item of decoded as unknown[]) {
            if (typeof item !== 'object' || item === null || !('mod' in item)) continue;
            const mod = decodeAndroidLyricMod(item.mod);
            if (!mod) continue;
            if (ids.has(mod.id)) return [];
            ids.add(mod.id);
            const content = contentKey(mod);
            const approvedContent = 'approvedContent' in item && item.approvedContent === content ? content : null;
            restored.push({ mod, approvedContent });
        }
        return restored;
    } catch {
        return [];
    }
};

interface AndroidModsState {
    readonly installed: readonly InstalledAndroidMod[];
    install(mod: AndroidLyricMod): AndroidModChange;
    setEnabled(expected: InstalledAndroidMod, enabled: boolean): AndroidModChange;
    uninstall(expected: InstalledAndroidMod): AndroidModChange;
}

interface ModStorage {
    available(): boolean;
    read(): string | null;
    write(value: string): void;
}

/** A failed write leaves the current registry and the saved list unchanged. */
export const createAndroidModsStore = (storage: ModStorage) => create<AndroidModsState>()((set, get) => {
    const commit = (installed: readonly InstalledAndroidMod[], result: AndroidModChange): AndroidModChange => {
        if (!storage.available()) return 'incompatible';
        try {
            storage.write(JSON.stringify(installed));
        } catch {
            return 'storageError';
        }
        set({ installed });
        return result;
    };
    return {
        installed: storage.available() ? restoreMods(storage.read()) : [],
        install: candidate => {
            const mod = decodeAndroidLyricMod(candidate);
            if (!mod || !storage.available()) return 'incompatible';
            const { installed } = get();
            const current = installed.find(entry => entry.mod.id === mod.id);
            if (current && contentKey(current.mod) === contentKey(mod)) return 'unchanged';
            if (!current && installed.length >= MAX_MODS) return 'limit';
            const next = { mod, approvedContent: null };
            return current
                ? commit(installed.map(entry => entry === current ? next : entry), 'updated')
                : commit([...installed, next], 'installed');
        },
        setEnabled: (expected, enabled) => {
            const { installed } = get();
            // A confirmation opened before an update or removal cannot approve different content.
            if (!installed.includes(expected)) return 'changed';
            return commit(installed.map(entry => entry === expected
                ? { mod: entry.mod, approvedContent: enabled ? contentKey(entry.mod) : null }
                : entry), enabled ? 'enabled' : 'disabled');
        },
        uninstall: expected => {
            const { installed } = get();
            if (!installed.includes(expected)) return 'changed';
            return commit(installed.filter(entry => entry !== expected), 'removed');
        },
    };
});

export const useAndroidModsStore = createAndroidModsStore({
    available: isCapacitorAndroid,
    read: () => readStoredString(STORAGE_KEY),
    write: value => { setStoredString(STORAGE_KEY, value); },
});
