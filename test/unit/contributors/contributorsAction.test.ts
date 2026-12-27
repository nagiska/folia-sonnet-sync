import { afterEach, expect, it, vi } from 'vitest';
import { hasContributors, openContributors, useContributorsOpen } from '@/components/contributors/contributorsAction';

// 帮助页和命令面板都依赖同一份名单和打开方式。
const host = vi.hoisted(() => ({ list: vi.fn(), native: vi.fn(), open: vi.fn() }));
vi.mock('@/utils/projectContributors', () => ({ getProjectContributors: host.list }));
vi.mock('@/utils/system/outsideLink', () => ({ opensThroughDesktopApp: host.native, openOutsideLink: host.open }));

afterEach(() => {
    useContributorsOpen.setState(false);
    vi.unstubAllGlobals();
    vi.resetAllMocks();
});

it('keeps the native view closed for builds with no contributors', () => {
    host.native.mockReturnValue(true);
    host.list.mockReturnValue([]);
    expect(hasContributors()).toBe(false);
    openContributors();
    expect(useContributorsOpen.getState()).toBe(false);
    expect(host.open).not.toHaveBeenCalled();
});

it('opens inside native hosts and in a separate tab on web', () => {
    host.list.mockReturnValue([{ name: 'Author' }]);
    host.native.mockReturnValue(true);
    openContributors();
    expect(useContributorsOpen.getState()).toBe(true);
    expect(host.open).not.toHaveBeenCalled();

    useContributorsOpen.setState(false);
    host.native.mockReturnValue(false);
    vi.stubGlobal('window', { location: { href: 'https://example.org/folia/?old' } });
    openContributors();
    expect(useContributorsOpen.getState()).toBe(false);
    expect(host.open).toHaveBeenCalledWith('https://example.org/folia/?contributors');
});
