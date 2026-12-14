import { describe, expect, it, vi } from 'vitest';
import { createAndroidSourceManager } from '@/services/onlineMusic/web/android/sourceManager';
import { ANDROID_SOURCE, verifyRelease } from '@/nativeBridge/api/netease/release';

// Exercise persistence separately from the real module. No network or user data is involved.
const setup = (saved: string | null = null) => {
    const stop = vi.fn();
    const host = {
        size: 2,
        available: () => true,
        setDisabled: vi.fn(),
        read: () => saved,
        save: vi.fn((record: string | null) => { saved = record; }),
        download: vi.fn(async () => new TextEncoder().encode('ok').buffer),
        verify: vi.fn(async (bytes: ArrayBuffer) => {
            if (new TextDecoder().decode(bytes) !== 'ok') throw new Error('bad digest');
            return 'ok';
        }),
        activate: vi.fn(async () => stop),
    };
    return { host, stop, state: createAndroidSourceManager(host).getState };
};

describe('Android source packages', () => {
    it('rejects desktop ZIPs and incorrect digests even when byte length matches', async () => {
        await expect(verifyRelease(new ArrayBuffer(4))).rejects.toThrow('size');
        await expect(verifyRelease(new ArrayBuffer(ANDROID_SOURCE.size))).rejects.toThrow('digest');
    });

    it('restores the approved source offline and never runs an unapproved replacement', async () => {
        const first = setup();
        expect(await first.state().install()).toBe(true);
        const restored = setup(first.host.read());
        expect(await restored.state().restore()).toBe(true);
        expect(restored.host.activate).toHaveBeenCalledWith('ok');
        expect(restored.host.download).not.toHaveBeenCalled();
        const altered = setup(JSON.stringify({ enabled: true, code: 'no' }));
        expect(await altered.state().restore()).toBe(false);
        expect(altered.state()).toMatchObject({ status: 'broken', error: 'invalid' });
        expect(altered.host.activate).not.toHaveBeenCalled();
        expect(await altered.state().install()).toBe(true);
    });

    it('can install a local asset, disable, restore disabled, re-enable and remove', async () => {
        const { host, state, stop } = setup();
        expect(await state().install(new File(['bad size'], 'web.mjs'))).toBe(false);
        expect(host.verify).not.toHaveBeenCalled();
        expect(await state().install(new File(['ok'], 'web.mjs'))).toBe(true);
        expect(host.download).not.toHaveBeenCalled();
        expect(await state().disable()).toBe(true);
        expect(stop).toHaveBeenCalledTimes(1);
        const next = setup(host.read());
        const restoring = next.state().restore();
        expect(next.host.setDisabled).toHaveBeenCalledWith(true);
        await restoring;
        expect(next.state().status).toBe('disabled');
        expect(next.host.activate).not.toHaveBeenCalled();
        await next.state().enable();
        expect(next.host.verify).toHaveBeenCalledTimes(2);
        expect(next.host.setDisabled).toHaveBeenLastCalledWith(false);
        await next.state().uninstall();
        expect(next.stop).toHaveBeenCalledTimes(1);
        expect(next.host.read()).toBeNull();
    });

    it('rejects concurrent changes, rolls back failed saves and allows retry', async () => {
        const { host, state, stop } = setup();
        host.save.mockImplementationOnce(() => { throw new Error('quota'); });
        const installing = state().install();
        expect(await state().install()).toBe(false);
        expect(await state().uninstall()).toBe(false);
        expect(await installing).toBe(false);
        expect(stop).toHaveBeenCalledTimes(1);
        expect(state()).toMatchObject({ status: 'absent', busy: false, error: 'storage' });
        expect(host.read()).toBeNull();
        expect(await state().install()).toBe(true);
        host.save.mockImplementationOnce(() => { throw new Error('quota'); });
        expect(await state().disable()).toBe(false);
        expect(state().status).toBe('enabled');
        expect(host.setDisabled).not.toHaveBeenCalledWith(true);
        expect(stop).toHaveBeenCalledTimes(1);
    });

    it('does not install outside Android or save when a download or activation fails', async () => {
        const { host, state } = setup();
        host.available = () => false;
        expect(await state().install()).toBe(false);
        expect(host.download).not.toHaveBeenCalled();
        host.available = () => true;
        host.download.mockRejectedValueOnce(new Error('offline'));
        expect(await state().install()).toBe(false);
        expect(state().error).toBe('download');
        host.activate.mockRejectedValueOnce(new Error('conflict'));
        expect(await state().install()).toBe(false);
        expect(state().error).toBe('activation');
        expect(host.save).not.toHaveBeenCalled();
    });
});
