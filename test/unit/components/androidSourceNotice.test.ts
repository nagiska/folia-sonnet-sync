// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// Android uses the upstream notice sequence but needs no desktop IPC or mod system.
vi.mock('@/platform/runtime', () => ({ isCapacitorAndroid: () => true }));
const db = vi.hoisted(() => ({ getFromCache: vi.fn() }));
vi.mock('@/services/db', () => db);
const ipc = vi.hoisted(() => ({ getSourceStates: vi.fn(), listMods: vi.fn() }));
vi.mock('@/mods/ipc', () => ipc);

const start = async () => {
    const notice = await import('@/components/external-sources/externalSourcesNotice');
    await notice.loadExternalSourcesNotice();
    return notice;
};

beforeEach(() => {
    vi.resetModules();
    localStorage.clear();
    db.getFromCache.mockReset().mockResolvedValue(null);
});
afterEach(() => { vi.restoreAllMocks(); });

describe('Android external source notice', () => {
    it('does not offer a download on a fresh install', async () => {
        const notice = await start();
        expect(notice.useExternalSourcesNoticeStore.getState().status).toBe('none');
        expect(ipc.getSourceStates).not.toHaveBeenCalled();
        expect(ipc.listMods).not.toHaveBeenCalled();
    });

    it('offers the old source once and leaves the stored session intact on dismissal', async () => {
        localStorage.setItem('online_provider:netease:cookie', 'old');
        const notice = await start();
        expect(notice.useExternalSourcesNoticeStore.getState()).toMatchObject({
            status: 'owed', items: [{ sourceId: 'netease', awesome: 'folium-netease', reason: 'used' }],
        });
        notice.closeExternalSourcesPrompt();
        expect(localStorage.getItem('online_provider:netease:cookie')).toBe('old');
        vi.resetModules();
        expect((await start()).useExternalSourcesNoticeStore.getState().status).toBe('none');
    });

    it('offers a queued source without a login and retries after a failed installation', async () => {
        db.getFromCache.mockResolvedValue([{ id: 53, providerId: 'netease' }]);
        const { useAndroidSourceStore } = await import('@/services/onlineMusic/web/android/sourceStore');
        const install = vi.fn().mockResolvedValueOnce(false).mockResolvedValueOnce(true);
        useAndroidSourceStore.setState({ install });
        const notice = await start();
        expect(notice.useExternalSourcesNoticeStore.getState().status).toBe('owed');
        notice.openExternalSourcesPrompt();
        await notice.installFromExternalSourcesPrompt();
        expect(notice.useExternalSourcesNoticeStore.getState()).toMatchObject({ isOpen: true, error: 'install-failed' });
        expect(localStorage.getItem('folia_external_source_notices')).toBeNull();
        await notice.installFromExternalSourcesPrompt();
        expect(notice.useExternalSourcesNoticeStore.getState()).toMatchObject({ isOpen: false, status: 'none' });
        expect(install).toHaveBeenCalledTimes(2);
        expect(ipc.getSourceStates).not.toHaveBeenCalled();
    });

    it('detects a legacy login without migrating credentials before consent', async () => {
        localStorage.setItem('netease_cookie', 'legacy');
        expect((await start()).useExternalSourcesNoticeStore.getState().status).toBe('owed');
        expect(localStorage.getItem('netease_cookie')).toBe('legacy');
        expect(localStorage.getItem('online_provider:netease:cookie')).toBeNull();
    });

    it('offers migration when a previous QR sign-in reached only the native bridge', async () => {
        localStorage.setItem('foliaBridgeNeteaseCookie', JSON.stringify('MUSIC_U=sample'));
        const notice = await start();
        expect(notice.useExternalSourcesNoticeStore.getState().status).toBe('owed');
        expect(localStorage.getItem('online_provider:netease:cookie')).toBeNull();
        notice.closeExternalSourcesPrompt();
        expect(localStorage.getItem('foliaBridgeNeteaseCookie')).toBe(JSON.stringify('MUSIC_U=sample'));
    });

    it('respects a disabled package', async () => {
        localStorage.setItem('active_online_provider_id', 'netease');
        const { useAndroidSourceStore } = await import('@/services/onlineMusic/web/android/sourceStore');
        useAndroidSourceStore.setState({ status: 'disabled' });
        expect((await start()).useExternalSourcesNoticeStore.getState().status).toBe('none');
    });
});
