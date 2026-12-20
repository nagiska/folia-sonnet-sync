// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Capacitor } from '@capacitor/core';
import manifest from '../../../docs/folium/examples/android-aurora/mod.json';
import animation from '../../../docs/folium/examples/android-aurora/animation.json';
import { COMMAND_PALETTE_COMMANDS, isCommandPaletteCommandEnabled } from '@/components/command-palette/commandRegistry';
import { localLibraryCommands } from '@/components/command-palette/commands/localLibraryCommands';
import { buildSettingsNavGroups } from '@/components/modal/settings/navigation/settingsNavModel';
import { buildSettingsSearchEntries } from '@/components/modal/settings/navigation/settingsNavSearch';
import { OPTIONS as lyrics } from '@/components/modal/settings/pages/LyricsPage';
import { OPTIONS as localLibrary } from '@/components/modal/settings/pages/LocalLibraryPage';
import { lyricFallbackBuildPlatforms } from '@/services/lyricFallback/policy';

// The Android shell offers the same actions in navigation, search and the command palette.
const names = (key: string) => key;
const searchEntries = (isAndroid: boolean) => buildSettingsSearchEntries(
    buildSettingsNavGroups(names, { isElectron: false, isAndroid }), { lyrics, localLibrary }, names, { isElectron: false },
);
const fallback = COMMAND_PALETTE_COMMANDS.find(command => command.id === 'lyric-fallback-toggle')!;
const fallbackRow = lyrics.find(row => row.id === 'lyricFallbackEnabledWeb')!;

beforeEach(() => {
    vi.spyOn(Capacitor, 'isNativePlatform').mockReturnValue(true);
    vi.spyOn(Capacitor, 'getPlatform').mockReturnValue('android');
    vi.stubGlobal('__LYRIC_FALLBACK_PLATFORMS__', ['qq', 'kugou']);
});
afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
});

describe('Android capabilities after the source migration', () => {
    it('offers Android mods and the new playback controls without Windows media commands', () => {
        const enabled = (id: string) => {
            const command = COMMAND_PALETTE_COMMANDS.find(entry => entry.id === id);
            expect(command, id).toBeDefined();
            return isCommandPaletteCommandEnabled(command!);
        };
        for (const id of ['settings-android-sources', 'settings-mods', 'settings-toggle-track-click-filtered-queue', 'library-wall-home-wide-seam-toggle']) {
            expect(enabled(id), id).toBe(true);
        }
        for (const id of ['settings-native-smtc', 'desktop-toggle-native-smtc', 'native-smtc-cover-size-512', 'clear-handwriting-stroke-cache']) {
            expect(enabled(id), id).toBe(false);
        }
    });

    it('keeps local library settings out of navigation, search and commands', () => {
        expect(searchEntries(true).some(entry => entry.sectionId === 'localLibrary')).toBe(false);
        for (const command of localLibraryCommands) expect(isCommandPaletteCommandEnabled(command), command.id).toBe(false);
        vi.mocked(Capacitor.isNativePlatform).mockReturnValue(false);
        expect(searchEntries(false).some(entry => entry.sectionId === 'localLibrary')).toBe(true);
        expect(localLibraryCommands.every(command => isCommandPaletteCommandEnabled(command))).toBe(true);
    });

    it.each(['', 'http://host.test/api', 'https://bad@host.test/api', 'broken'])('skips a missing or invalid Android relay (%s)', base => {
        vi.stubEnv('VITE_FOLIA_API_BASE', base);
        expect(lyricFallbackBuildPlatforms()).toEqual([]);
        expect(fallbackRow.available?.()).toBe(false);
        expect(isCommandPaletteCommandEnabled(fallback)).toBe(false);
        expect(searchEntries(true).some(entry => entry.targetId === fallbackRow.id)).toBe(false);
    });

    it('keeps the relay available for a configured Android build or ordinary web', () => {
        vi.stubEnv('VITE_FOLIA_API_BASE', 'https://host.test/api');
        expect(lyricFallbackBuildPlatforms()).toEqual(['qq', 'kugou']);
        expect(fallbackRow.available?.()).toBe(true);
        expect(isCommandPaletteCommandEnabled(fallback)).toBe(true);
        vi.mocked(Capacitor.isNativePlatform).mockReturnValue(false);
        vi.stubEnv('VITE_FOLIA_API_BASE', '');
        expect(lyricFallbackBuildPlatforms()).toEqual(['qq', 'kugou']);
        expect(fallbackRow.available?.()).toBe(true);
        expect(isCommandPaletteCommandEnabled(fallback)).toBe(true);
    });
    it('only offers direct disable for active modules and drops stale animation commands', async () => {
        const { installSourceSwitchCommands } = await import('@/components/command-palette/sourceSwitchCommandsInstaller');
        const { useAndroidSourceStore } = await import('@/services/onlineMusic/web/android/sourceStore');
        const { useAndroidModsStore, isAndroidModEnabled } = await import('@/mods/android/modStore');
        const { decodeAndroidLyricMod } = await import('@/mods/android/modPackage');
        const sample = decodeAndroidLyricMod({ ...manifest, animation })!;
        const disable = vi.fn().mockResolvedValue(true);
        const command = (id: string) => COMMAND_PALETTE_COMMANDS.find(entry => entry.id === id && isCommandPaletteCommandEnabled(entry));
        const sourceId = 'source-disable-netease';
        const animationId = 'android-lyric-disable-' + sample.id;
        installSourceSwitchCommands();
        expect(command(sourceId)).toBeUndefined();
        useAndroidSourceStore.setState({ status: 'enabled', busy: true, disable });
        expect(command(sourceId)).toBeUndefined();
        useAndroidSourceStore.setState({ busy: false });
        expect(command(sourceId)).toBeDefined();
        expect(await command(sourceId)!.execute('', {} as never)).toBe(true);
        expect(disable).toHaveBeenCalledOnce();
        expect(command('source-enable-netease')).toBeUndefined();
        const mods = useAndroidModsStore.getState;
        expect(mods().install(sample)).toBe('installed');
        expect(command(animationId)).toBeUndefined();
        expect(mods().setEnabled(mods().installed[0], true)).toBe('enabled');
        const enabled = command(animationId)!;
        expect(enabled.title).toContain(sample.name);
        expect(await enabled.execute('', {} as never)).toBe(true);
        expect(isAndroidModEnabled(mods().installed[0])).toBe(false);
        expect(command(animationId)).toBeUndefined();
        expect(mods().setEnabled(mods().installed[0], true)).toBe('enabled');
        expect(await enabled.execute('', {} as never)).toBe(false);
        expect(isAndroidModEnabled(mods().installed[0])).toBe(true);
        expect(mods().uninstall(mods().installed[0])).toBe('removed');
        useAndroidSourceStore.setState(useAndroidSourceStore.getInitialState(), true);
    });
});
