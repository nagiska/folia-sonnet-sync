import type { FoliumSourceDef, FoliumSourcePageStore } from '@/mods/folium/sources/contract';
import type { ExternalWebSourceEnv, ExternalWebSourceModule } from '@/services/onlineMusic/web/externalWebSources';
import { readStoredString } from '@/stores/storagePrimitives';
import { BRIDGE_COOKIE_STORAGE_KEYS, parseCookieString } from '../cookies.js';
import { ANDROID_SOURCE } from './release';
import { BRIDGE_ORIGIN, BRIDGE_SESSION } from './transport';

// Only the approved local module needs to know whether the Android bridge already has a signed-in account.
const hasLocalAccount = (): boolean => {
    const saved = readStoredString(BRIDGE_COOKIE_STORAGE_KEYS[ANDROID_SOURCE.sourceId]);
    if (!saved) return false;
    try {
        const value: unknown = JSON.parse(saved);
        if (typeof value !== 'string') return false;
        const cookies = parseCookieString(value);
        return 'MUSIC_U' in cookies && Boolean(cookies.MUSIC_U);
    } catch {
        return false;
    }
};

// Let the bridge provide its own session. A guest registration would otherwise override it on search and playback.
const localPageStore = (store: FoliumSourcePageStore, lifetime: AbortSignal): FoliumSourcePageStore => ({
    ...store,
    get: key => {
        if (lifetime.aborted) return null;
        const value = store.get(key);
        if (key !== 'cookie' || value || store.get('bridgeSessionEnded')) return value;
        return hasLocalAccount() ? BRIDGE_SESSION : value;
    },
    set: (key, value) => {
        if (lifetime.aborted) return;
        // Logout and expiry must win even if cleanup on the native side is delayed or the app restarts.
        if (key === 'cookie') store.set('bridgeSessionEnded', value === null && hasLocalAccount() ? '1' : null);
        store.set(key, value);
    },
});

// The web self-check probes GET / on an API server. The local bridge only handles named operations.
const localCapabilities = (source: FoliumSourceDef): FoliumSourceDef => {
    const auth = source.capabilities['auth@1'];
    if (!auth) return source;
    const local = { ...auth };
    delete local.canRunLoginSelfCheck;
    delete local.runLoginSelfCheck;
    return { ...source, capabilities: { ...source.capabilities, 'auth@1': local } };
};

export const createAndroidSource = (
    module: Pick<ExternalWebSourceModule, 'createSource'>,
    env: ExternalWebSourceEnv,
    lifetime: AbortSignal,
): FoliumSourceDef | FoliumSourceDef[] => {
    if (env.web.apiBase !== BRIDGE_ORIGIN) return module.createSource(env);
    const store = localPageStore(env.pageStore(ANDROID_SOURCE.sourceId), lifetime);
    const sources = module.createSource({
        ...env,
        pageStore: id => id === ANDROID_SOURCE.sourceId ? store : env.pageStore(id),
    });
    return Array.isArray(sources) ? sources.map(localCapabilities) : localCapabilities(sources);
};
