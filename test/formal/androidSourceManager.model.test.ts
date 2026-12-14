import { expect, it } from 'vitest';
import { createAndroidSourceManager } from '@/services/onlineMusic/web/android/sourceManager';
import { explore } from './explorer';

// Every action may arrive during a download. Compare the live registry, persisted approval and UI after each step.
const setup = () => {
    let record: string | null = null;
    let active = 0;
    let disabled = false;
    let failedSave = false;
    let finish: ((ok: boolean) => void) | undefined;
    let pending: Promise<boolean> | undefined;
    const manager = createAndroidSourceManager({
        size: 1,
        available: () => true,
        setDisabled: value => { disabled = value; },
        read: () => record,
        save: value => {
            if (failedSave) throw new Error('Storage full');
            record = value;
        },
        download: () => new Promise((resolve, reject) => {
            finish = ok => { if (ok) resolve(new ArrayBuffer(1)); else reject(new Error('Offline')); };
        }),
        verify: async () => 'x',
        activate: async () => {
            active++;
            return () => { active--; };
        },
    });
    return {
        manager,
        install: () => {
            const already = manager.getState().busy;
            const started = manager.getState().install();
            if (!already && finish) pending = started;
        },
        settle: async (ok: boolean) => {
            finish?.(ok);
            await pending;
            finish = undefined;
            pending = undefined;
        },
        toggle: () => { failedSave = !failedSave; },
        observe: () => ({
            status: manager.getState().status,
            busy: manager.getState().busy,
            downloading: Boolean(finish),
            saved: record === null ? 'absent' : (JSON.parse(record) as { enabled: boolean }).enabled ? 'enabled' : 'disabled',
            active,
            disabled,
            failedSave,
        }),
    };
};

it('keeps one live registration per approval and settles after each download', async () => {
    const result = await explore({
        name: 'Android source approval',
        setup,
        observe: system => system.observe(),
        actions: () => [
            { label: 'install', run: system => { system.install(); } },
            { label: 'enable', run: async system => { await system.manager.getState().enable(); } },
            { label: 'disable', run: async system => { await system.manager.getState().disable(); } },
            { label: 'uninstall', run: async system => { await system.manager.getState().uninstall(); } },
            { label: 'change quota', run: system => { system.toggle(); } },
            { label: 'downloaded', run: system => system.settle(true) },
            { label: 'failed', run: system => system.settle(false) },
        ],
        invariants: {
            host: state => state.active === Number(state.status === 'enabled') ? null : 'unexpected registration count',
            fallback: state => state.disabled === (state.status === 'disabled') ? null : 'fallback switch diverged',
            storage: state => state.status === state.saved ? null : 'saved approval diverged',
            waiting: state => state.busy === state.downloading ? null : 'busy without pending download',
        },
        eventually: {
            idle: { drive: system => system.settle(true), holds: state => state.busy ? 'stuck' : null },
        },
        maxDepth: 8,
    });
    expect(result.exhausted).toBe(true);
});
