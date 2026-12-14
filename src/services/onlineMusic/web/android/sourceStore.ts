import { BRIDGE_COOKIE_STORAGE_KEYS } from '@/nativeBridge/api/cookies.js';
import { isCapacitorAndroid } from '@/platform/runtime';
import { listStoredKeysStartingWith, readStoredKey, removeStoredKey, setStoredString } from '@/stores/storagePrimitives';
import { getSourceStates, setSourceStates } from '../../sourceStates';
import { nativeHttpRequest } from '../../../nativeAndroidBridge';
import { ANDROID_SOURCE, verifyRelease } from '@/nativeBridge/api/netease/release';
import { createAndroidSourceManager } from './sourceManager';

// Android installs only the reviewed web asset, never an Electron ZIP or an arbitrary user URL.
export { ANDROID_SOURCE };
const SOURCE_KEY = 'folia_android_source_package';
// A QR sign-in can have reached the local bridge while the page was still waiting for the profile.
export const hasAndroidBridgeSession = (): boolean => {
    const key = BRIDGE_COOKIE_STORAGE_KEYS[ANDROID_SOURCE.sourceId];
    return listStoredKeysStartingWith([key]).includes(key);
};

export const useAndroidSourceStore = createAndroidSourceManager({
    available: isCapacitorAndroid,
    size: ANDROID_SOURCE.size,
    read: () => readStoredKey(SOURCE_KEY),
    save: record => {
        if (record === null) removeStoredKey(SOURCE_KEY);
        else setStoredString(SOURCE_KEY, record);
    },
    setDisabled: disabled => {
        const { [ANDROID_SOURCE.sourceId]: previous, ...others } = getSourceStates();
        if ((previous === 'disabled') === disabled) return;
        setSourceStates(disabled ? { ...others, [ANDROID_SOURCE.sourceId]: 'disabled' } : others);
    },
    download: async () => {
        const response = await nativeHttpRequest(ANDROID_SOURCE.url, { headers: { Cookie: '' }, timeoutMs: 30_000 });
        if (!response.ok) throw new Error('Source unavailable');
        return response.arrayBuffer();
    },
    verify: verifyRelease,
    activate: async code => (await import('@/nativeBridge/api/netease/webSource')).activateRelease(code),
});
