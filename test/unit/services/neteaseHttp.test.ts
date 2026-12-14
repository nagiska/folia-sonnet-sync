import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createSourceFetch, sourceApiBase } from '@/nativeBridge/api/netease/transport';
import { NATIVE_NETEASE_HOST } from '@/nativeBridge/api/netease/http';

// The external web module sends the session via the URL. Only the selected backend or local adapter may see it.
const transport = vi.hoisted(() => ({ nativeGet: vi.fn(), isAndroid: vi.fn(), bridge: vi.fn() }));
vi.mock('@capacitor/core', () => ({ CapacitorHttp: { get: transport.nativeGet } }));
vi.mock('@/services/foliaExtensionBridge', () => ({ requestFoliaExtension: transport.bridge }));
vi.mock('@/platform/runtime', () => ({ isCapacitorAndroid: transport.isAndroid }));

const base = sourceApiBase('extension');
const session = 'MUSIC_U=test-session; __csrf=test-csrf';
const route = '/song/url/v1?id=347230&cookie=' + encodeURIComponent(session);

beforeEach(() => {
    vi.resetAllMocks();
    transport.isAndroid.mockReturnValue(true);
    vi.stubGlobal('fetch', vi.fn());
});
afterEach(() => { vi.unstubAllGlobals(); });

describe('mobile web source transport', () => {
    it('keeps the old session in the local bridge, including the exact route and song id', async () => {
        const request = createSourceFetch(base, new AbortController().signal);
        transport.bridge.mockResolvedValue({ code: 200, data: [] });
        expect(await (await request(base + route)).json()).toEqual({ code: 200, data: [] });
        expect(transport.bridge).toHaveBeenCalledWith(expect.objectContaining({
            provider: 'netease', operation: '/song/url/v1', path: '/song/url/v1',
            query: { cookie: session, id: '347230' },
        }));
        expect(fetch).not.toHaveBeenCalled();
        expect(transport.nativeGet).not.toHaveBeenCalled();
    });

    it('shares in-flight guest registration and allows a fresh one after it settles', async () => {
        const request = createSourceFetch(base, new AbortController().signal);
        const register = () => request(base + '/register/anonimous?timestamp=123');
        transport.bridge.mockResolvedValue({ cookie: 'MUSIC_A=guest' });
        const responses = await Promise.all([register(), register()]);
        expect(transport.bridge).toHaveBeenCalledTimes(1);
        for (const response of responses) expect(await response.json()).toEqual({ cookie: 'MUSIC_A=guest' });
        await register();
        expect(transport.bridge).toHaveBeenCalledTimes(2);
    });

    it.each([null, { __foliaBridgeError: 'AUTH_REQUIRED' }])('never falls back to a server on bridge failure (%o)', async answer => {
        transport.bridge.mockResolvedValue(answer);
        await expect(createSourceFetch(base, new AbortController().signal)(base + route)).rejects.toThrow('Local source');
        expect(fetch).not.toHaveBeenCalled();
    });

    it('rejects other hosts, unsafe configuration, and late results after unloading', async () => {
        const controller = new AbortController();
        const request = createSourceFetch(base, controller.signal);
        await expect(request(base + '.example.org' + route)).rejects.toThrow('Unexpected');
        expect(() => sourceApiBase('http://example.org')).toThrow();
        expect(() => sourceApiBase('https://user@example.org')).toThrow();
        transport.bridge.mockResolvedValue({ code: 200 });
        const pending = request(base + route);
        controller.abort();
        await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
        await expect(request(base + route)).rejects.toMatchObject({ name: 'AbortError' });
        expect(transport.bridge).toHaveBeenCalledTimes(1);
        expect(fetch).not.toHaveBeenCalled();
    });

    it('preserves the explicitly configured HTTPS native host and non-JSON responses', async () => {
        const host = sourceApiBase('https://' + NATIVE_NETEASE_HOST + '/');
        const request = createSourceFetch(host, new AbortController().signal);
        transport.nativeGet.mockResolvedValue({ status: 502, data: '<html>offline</html>' });
        const result = await request(host + route);
        expect(result.status).toBe(502);
        expect(await result.text()).toBe('<html>offline</html>');
        expect(transport.nativeGet).toHaveBeenCalledWith(expect.objectContaining({
            url: host + route, headers: expect.objectContaining({ 'ngrok-skip-browser-warning': 'true' }),
        }));
        expect(fetch).not.toHaveBeenCalled();
    });

    it('preserves an empty body from the native host', async () => {
        const host = sourceApiBase('https://' + NATIVE_NETEASE_HOST);
        const request = createSourceFetch(host, new AbortController().signal);
        transport.nativeGet.mockResolvedValue({ status: 502 });
        expect(await (await request(host + route)).text()).toBe('');
    });

    it('uses browser fetch only for the selected alternative HTTPS API', async () => {
        const host = sourceApiBase('https://api.example.com/demo');
        const request = createSourceFetch(host, new AbortController().signal);
        vi.mocked(fetch).mockResolvedValue(new Response('{"code":200}'));
        expect(await (await request(host + route)).json()).toEqual({ code: 200 });
        expect(fetch).toHaveBeenCalledWith(host + route, {});
        expect(transport.nativeGet).not.toHaveBeenCalled();
        expect(transport.bridge).not.toHaveBeenCalled();
    });
});
