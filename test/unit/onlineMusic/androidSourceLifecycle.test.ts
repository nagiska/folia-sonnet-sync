// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Capacitor } from '@capacitor/core';
import { createFoliumPageStore } from '@/mods/folium/registries/sourcePageStore';
import { FOLIUM_HOST_VERSION } from '@/mods/folium/shared';
import { createFoliumSourceError } from '@/mods/folium/sources/errors';
import { createFoliumI18n } from '@/mods/folium/sources/i18n';
import { createAndroidSource } from '@/nativeBridge/api/netease/localSource';
import type * as NeteaseRelease from '@/nativeBridge/api/netease/release';
import { createSourceFetch, sourceApiBase } from '@/nativeBridge/api/netease/transport';
import { requestFoliaExtension } from '@/services/foliaExtensionBridge';
import { installLyricFallbackPolicy } from '@/services/lyricFallback/policy';
import { getSourceStates, setSourceStates } from '@/services/onlineMusic/sourceStates';
import { useAndroidSourceStore } from '@/services/onlineMusic/web/android/sourceStore';
import type { ExternalWebSourceEnv } from '@/services/onlineMusic/web/externalWebSources';
import { getLyricSourceFallbackPolicy } from '@/utils/lyrics/lyricSources';

// Exercise the local adapter without downloading third-party code or contacting a music service.
vi.mock('@/services/foliaExtensionBridge', () => ({ requestFoliaExtension: vi.fn() }));
vi.mock('@/nativeBridge/api/netease/release', async original => ({
    ...await original<typeof NeteaseRelease>(),
    verifyRelease: async () => 'ok',
}));
vi.mock('@/nativeBridge/api/netease/webSource', () => ({ activateRelease: async () => vi.fn() }));

const setup = (apiBase = sourceApiBase('extension')) => {
    const controller = new AbortController();
    const text = createFoliumI18n(key => key);
    const createSource = vi.fn((env: ExternalWebSourceEnv) => ({
        id: 'netease', displayName: env.text('name'),
        capabilities: {
            'auth@1': {
                getLoginStatus: async () => null,
                logout: async () => { env.pageStore('netease').set('cookie', null); },
                startLogin: async () => 'qr-key',
                canRunLoginSelfCheck: () => true,
                runLoginSelfCheck: async () => null,
            },
        },
    }));
    const source = createAndroidSource({ createSource }, {
        modId: 'folium-netease',
        text: text.key,
        translate: text.text,
        error: createFoliumSourceError,
        isPureMusicText: () => false,
        folium: { ...FOLIUM_HOST_VERSION },
        call: async () => { throw new Error('Unexpected RPC'); },
        pageStore: id => createFoliumPageStore(id, controller.signal),
        web: { apiBase },
    }, controller.signal);
    const store = createSource.mock.calls[0][0].pageStore('netease');
    const auth = (Array.isArray(source) ? source[0] : source).capabilities['auth@1']!;
    return { controller, auth, store, apiBase };
};

afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    localStorage.clear();
    setSourceStates({});
    useAndroidSourceStore.setState(useAndroidSourceStore.getInitialState(), true);
});

describe('approved Android source sessions', () => {
    it('lets the bridge supply its own account without copying it into the module or sending a guest', async () => {
        const saved = JSON.stringify('MUSIC_U=bridge-only; __csrf=test');
        localStorage.setItem('foliaBridgeNeteaseCookie', saved);
        localStorage.setItem('netease_anonymous_cookie', 'MUSIC_A=guest');
        const { controller, auth, store, apiBase } = setup();
        const account = store.get('cookie');
        expect(account).toBeTruthy();
        expect(account).not.toContain('bridge-only');
        expect(store.get('anonymous_cookie')).toBe('MUSIC_A=guest');
        expect(localStorage.getItem('online_provider:netease:cookie')).toBeNull();
        vi.mocked(requestFoliaExtension).mockResolvedValue({ code: 200 });
        const request = createSourceFetch(apiBase, controller.signal);
        await request(apiBase + '/cloudsearch?keywords=example&cookie=' + encodeURIComponent(account!));
        expect(requestFoliaExtension).toHaveBeenCalledWith(expect.objectContaining({ query: { keywords: 'example' } }));
        await auth.logout();
        expect(store.get('cookie')).toBeNull();
        expect(setup().store.get('cookie')).toBeNull();
        expect(localStorage.getItem('foliaBridgeNeteaseCookie')).toBe(saved);
    });

    it('prefers a migrated page account and ignores a delayed update after removal', () => {
        localStorage.setItem('foliaBridgeNeteaseCookie', JSON.stringify('MUSIC_U=bridge-only'));
        localStorage.setItem('netease_cookie', 'MUSIC_U=page');
        const { controller, store } = setup();
        expect(store.get('cookie')).toBe('MUSIC_U=page');
        controller.abort();
        expect(store.get('cookie')).toBeNull();
        store.set('cookie', null);
        expect(setup().store.get('cookie')).toBe('MUSIC_U=page');
    });

    it.each(['broken', '{}', '"MUSIC_A=guest; __csrf=anon"', '"MUSIC_U="'])('ignores a guest or invalid bridge value (%s)', saved => {
        localStorage.setItem('foliaBridgeNeteaseCookie', saved);
        expect(setup().store.get('cookie')).toBeNull();
    });

    it('keeps QR login locally and only offers the server probe on an explicit HTTPS API', async () => {
        localStorage.setItem('foliaBridgeNeteaseCookie', JSON.stringify('MUSIC_U=bridge-only'));
        const { auth } = setup();
        expect(await auth.startLogin?.()).toBe('qr-key');
        expect(auth.canRunLoginSelfCheck).toBeUndefined();
        expect(auth.runLoginSelfCheck).toBeUndefined();
        const remote = setup(sourceApiBase('https://example.org/api'));
        expect(remote.store.get('cookie')).toBeNull();
        expect(remote.auth.canRunLoginSelfCheck?.()).toBe(true);
        expect(remote.auth.runLoginSelfCheck).toBeTypeOf('function');
    });

    it('stops even previously acquired anonymous access after disabling, including across a restart', async () => {
        vi.spyOn(Capacitor, 'isNativePlatform').mockReturnValue(true);
        vi.spyOn(Capacitor, 'getPlatform').mockReturnValue('android');
        vi.stubGlobal('__LYRIC_FALLBACK_PLATFORMS__', ['netease']);
        vi.stubEnv('VITE_FOLIA_API_BASE', 'https://example.org/api');
        setSourceStates({ qq: 'matching' });
        const dispose = installLyricFallbackPolicy();
        try {
            const search = vi.fn(async () => []);
            const access = getLyricSourceFallbackPolicy().reach!('netease', {
                search, fetch: async () => null, songKey: song => String(song.id),
                getChorusRanges: async () => [], getSongDetail: async () => null,
            }, 'foreground');
            const state = useAndroidSourceStore.getState;
            localStorage.setItem('folia_android_source_package', JSON.stringify({ enabled: false, code: 'ok' }));
            const restoring = state().restore();
            await expect(access.search('before restore', 1)).rejects.toMatchObject({ reason: 'off' });
            expect(await restoring).toBe(true);
            expect(getSourceStates()).toEqual({ qq: 'matching', netease: 'disabled' });
            expect(await state().enable()).toBe(true);
            expect(await access.search('enabled', 1)).toEqual([]);
            expect(await state().disable()).toBe(true);
            await expect(access.search('disabled', 1)).rejects.toMatchObject({ reason: 'off' });
            expect(search).toHaveBeenCalledOnce();
            expect(await state().uninstall()).toBe(true);
            expect(getSourceStates()).toEqual({ qq: 'matching' });
        } finally {
            dispose();
        }
    });
});
