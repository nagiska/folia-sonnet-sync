import { isCapacitorAndroid } from '@/platform/runtime';
import { readStoredKey, removeStoredKey, setStoredString } from '@/stores/storagePrimitives';
import { nativeHttpRequest } from '../../../nativeAndroidBridge';
import { ANDROID_SOURCE, verifyRelease } from '@/nativeBridge/api/netease/release';
import { createAndroidSourceManager } from './sourceManager';

// Android installs only the reviewed web asset, never an Electron ZIP or an arbitrary user URL.
export { ANDROID_SOURCE };
const SOURCE_KEY = 'folia_android_source_package';
export const useAndroidSourceStore = createAndroidSourceManager({
    available: isCapacitorAndroid,
    size: ANDROID_SOURCE.size,
    read: () => readStoredKey(SOURCE_KEY),
    save: record => {
        if (record === null) removeStoredKey(SOURCE_KEY);
        else setStoredString(SOURCE_KEY, record);
    },
    download: async () => {
        const response = await nativeHttpRequest(ANDROID_SOURCE.url, { headers: { Cookie: '' }, timeoutMs: 30_000 });
        if (!response.ok) throw new Error('Source unavailable');
        return response.arrayBuffer();
    },
    verify: verifyRelease,
    activate: async code => (await import('@/nativeBridge/api/netease/webSource')).activateRelease(code),
});
