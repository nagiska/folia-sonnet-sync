// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import i18n from '@/i18n/config';
import type * as runtime from '@/platform/runtime';
import { AndroidSourceGroup } from '@/components/modal/settings/pages/AndroidSourceGroup';
import { useAndroidSourceStore } from '@/services/onlineMusic/web/android/sourceStore';

// Exercise the actual settings controls and consent dialog without downloading or executing a third-party source.
vi.mock('@/platform/runtime', async original => ({
    ...await original<typeof runtime>(),
    isCapacitorAndroid: () => true,
}));

let host: HTMLElement;
let root: Root;
const install = vi.fn().mockResolvedValue(true);
const enable = vi.fn().mockResolvedValue(true);
const uninstall = vi.fn().mockResolvedValue(true);
const button = (scope: ParentNode, key: string) => {
    const match = Array.from(scope.querySelectorAll('button')).find(el => el.textContent?.trim() === i18n.t(key));
    if (!match) throw new Error('Expected button ' + key);
    return match;
};
const click = (scope: ParentNode, key: string) => act(() => { button(scope, key).click(); });
const dialog = () => {
    const panel = document.querySelector('[role="dialog"]');
    if (!panel) throw new Error('Missing confirmation');
    return panel;
};

beforeEach(() => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    host = document.body.appendChild(document.createElement('div'));
    root = createRoot(host);
    useAndroidSourceStore.setState({ install, enable, uninstall });
    act(() => { root.render(React.createElement(AndroidSourceGroup)); });
});
afterEach(() => {
    act(() => { root.unmount(); });
    host.remove();
    useAndroidSourceStore.setState(useAndroidSourceStore.getInitialState(), true);
    vi.unstubAllGlobals();
    vi.clearAllMocks();
});

describe('Android source settings', () => {
    it('keeps download opt-in and supports cancelling the trust prompt', () => {
        expect(host.textContent).toContain(i18n.t('androidSources.desktopOnly'));
        click(host, 'externalSources.installAction');
        expect(dialog().textContent).toContain(i18n.t('androidSources.trust'));
        click(dialog(), 'status.cancel');
        expect(install).not.toHaveBeenCalled();
    });

    it('downloads only after confirmation', () => {
        click(host, 'externalSources.installAction');
        expect(install).not.toHaveBeenCalled();
        click(dialog(), 'externalSources.installAction');
        expect(install).toHaveBeenCalledExactlyOnceWith(undefined);
    });

    it('keeps the selected web module through the file confirmation', () => {
        const file = new File(['module'], 'web.mjs');
        const input = host.querySelector('input[type=file]')!;
        Object.defineProperty(input, 'files', { value: { item: () => file } });
        act(() => { input.dispatchEvent(new Event('change', { bubbles: true })); });
        expect(install).not.toHaveBeenCalled();
        click(dialog(), 'androidSources.installFile');
        expect(install).toHaveBeenCalledExactlyOnceWith(file);
    });

    it.each(['enable', 'uninstall'] as const)('keeps %s distinct from installation', action => {
        act(() => { useAndroidSourceStore.setState({ status: 'disabled' }); });
        click(host, 'mods.android.' + action);
        const handler = action === 'enable' ? enable : uninstall;
        expect(handler).not.toHaveBeenCalled();
        click(dialog(), 'mods.android.' + action);
        expect(handler).toHaveBeenCalledOnce();
        expect(install).not.toHaveBeenCalled();
    });
});
