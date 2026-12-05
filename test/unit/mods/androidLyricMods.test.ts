import { strToU8, zipSync } from 'fflate';
import { describe, expect, it, vi } from 'vitest';
import sampleManifest from '../../../docs/folium/examples/android-aurora/mod.json';
import sampleAnimation from '../../../docs/folium/examples/android-aurora/animation.json';
import { parseAndroidLyricModZip, ANDROID_MOD_MAX_ARCHIVE_BYTES, type AndroidLyricMod } from '@/mods/android/modPackage';
import { createAndroidModsStore, isAndroidModEnabled } from '@/mods/android/modStore';
import { buildSettingsNavGroups, flattenSettingsNavItems } from '@/components/modal/settings/navigation/settingsNavModel';
import { getAvailableSettingsSectionIds } from '@/components/modal/settings/navigation/settingsLastSection';

// Build fixtures with the same two source files people can package for Android.

const toJson = (value: unknown) => strToU8(JSON.stringify(value));
const zipSample = (manifest: unknown = sampleManifest, animation: unknown = sampleAnimation, extra: Record<string, Uint8Array> = {}) => (
    zipSync({ 'mod.json': toJson(manifest), 'animation.json': toJson(animation), ...extra })
);
const packageOf = (changes: Partial<AndroidLyricMod> = {}) => ({ ...parseAndroidLyricModZip(zipSample()), ...changes });

const makeStorage = (available = true) => {
    let saved: string | null = null;
    return {
        available: () => available,
        read: () => saved,
        write: vi.fn((value: string) => { saved = value; }),
    };
};

describe('Android community lyric packages', () => {
    it('imports the distributable Aurora sample as data', () => {
        const parsed = parseAndroidLyricModZip(zipSample());
        expect(parsed).toEqual({ ...sampleManifest, animation: sampleAnimation });
        expect(parseAndroidLyricModZip(zipSync({ 'mod.json': toJson(sampleManifest), 'animation.json': toJson(sampleAnimation) }, { level: 0 })))
            .toEqual(parsed);
    });

    it('rejects extra files, nested layouts, and desktop metadata', () => {
        expect(() => parseAndroidLyricModZip(zipSample(sampleManifest, sampleAnimation, { 'client.mjs': strToU8('export default null;') })))
            .toThrow('incompatible');
        expect(() => parseAndroidLyricModZip(zipSample({ ...sampleManifest, client: 'client.mjs' }))).toThrow('incompatible');
        expect(() => parseAndroidLyricModZip(zipSync({ 'test/mod.json': toJson(sampleManifest) }))).toThrow('incompatible');
        expect(() => parseAndroidLyricModZip(zipSync({ 'mod.json': toJson(sampleManifest) }))).toThrow('incompatible');
    });

    it('rejects unknown effects, out-of-range values, and non-data fields', () => {
        for (const tint of [{ hue: -1 }, { glowPx: 25 }, { liftPx: 3.5 }, { effect: 'different' }, { source: 'file' }]) {
            expect(() => parseAndroidLyricModZip(zipSample(sampleManifest, { ...sampleAnimation, ...tint }))).toThrow('incompatible');
        }
        expect(() => parseAndroidLyricModZip(zipSample({ ...sampleManifest, id: 'not valid' }))).toThrow('incompatible');
        expect(() => parseAndroidLyricModZip(zipSample({ ...sampleManifest, name: 'test\u202emod' }))).toThrow('incompatible');
    });

    it('limits archive size and inflated JSON, and diagnoses unreadable data', () => {
        expect(() => parseAndroidLyricModZip(new Uint8Array(ANDROID_MOD_MAX_ARCHIVE_BYTES + 1))).toThrow('tooLarge');
        expect(() => parseAndroidLyricModZip(zipSample({ ...sampleManifest, name: 'a'.repeat(5000) }))).toThrow('tooLarge');
        expect(() => parseAndroidLyricModZip(strToU8('not a ZIP'))).toThrow('invalidZip');
        expect(() => parseAndroidLyricModZip(zipSync({ 'mod.json': strToU8('not JSON'), 'animation.json': toJson(sampleAnimation) })))
            .toThrow('invalidZip');
    });
});

describe('local Android mod approval', () => {
    it('installs disabled, enables one package, and persists disable and uninstall', () => {
        const storage = makeStorage();
        const store = createAndroidModsStore(storage);
        expect(store.getState().install(packageOf())).toBe('installed');
        const entry = store.getState().installed[0];
        expect(isAndroidModEnabled(entry)).toBe(false);
        expect(store.getState().setEnabled(entry, true)).toBe('enabled');
        expect(store.getState().install(packageOf())).toBe('unchanged');
        const reopened = createAndroidModsStore(storage);
        expect(isAndroidModEnabled(reopened.getState().installed[0])).toBe(true);
        expect(reopened.getState().setEnabled(reopened.getState().installed[0], false)).toBe('disabled');
        expect(isAndroidModEnabled(reopened.getState().installed[0])).toBe(false);
        expect(reopened.getState().uninstall(reopened.getState().installed[0])).toBe('removed');
        expect(createAndroidModsStore(storage).getState().installed).toEqual([]);
    });

    it('does not let an approval survive a replacement or a stale confirmation', () => {
        const store = createAndroidModsStore(makeStorage());
        store.getState().install(packageOf());
        store.getState().setEnabled(store.getState().installed[0], true);
        const old = store.getState().installed[0];
        expect(store.getState().install(packageOf({ version: '1.0.1' }))).toBe('updated');
        expect(store.getState().setEnabled(old, true)).toBe('changed');
        expect(isAndroidModEnabled(store.getState().installed[0])).toBe(false);
    });

    it('revalidates persisted packages and ignores stale content approvals', () => {
        const storage = makeStorage();
        const current = packageOf();
        storage.write(JSON.stringify([
            { mod: { ...current, version: '1.0.2' }, approvedContent: JSON.stringify(current) },
            { mod: { ...current, id: 'other', animation: { ...current.animation, liftPx: 9 } }, approvedContent: null },
        ]));
        const { installed } = createAndroidModsStore(storage).getState();
        expect(installed).toHaveLength(1);
        expect(isAndroidModEnabled(installed[0])).toBe(false);
    });

    it('caps the installed list and leaves state unchanged if persistence fails', () => {
        const storage = makeStorage();
        const store = createAndroidModsStore(storage);
        for (let i = 0; i < 12; i += 1) expect(store.getState().install(packageOf({ id: `test-${i}` }))).toBe('installed');
        expect(store.getState().install(packageOf())).toBe('limit');
        storage.write.mockImplementation(() => { throw new Error('Storage full'); });
        expect(store.getState().setEnabled(store.getState().installed[0], true)).toBe('storageError');
        expect(isAndroidModEnabled(store.getState().installed[0])).toBe(false);
    });

    it('does not restore or change local mod state off Android', () => {
        const storage = makeStorage(false);
        storage.write(JSON.stringify([{ mod: packageOf(), approvedContent: null }]));
        storage.write.mockClear();
        const store = createAndroidModsStore(storage);
        expect(store.getState().installed).toEqual([]);
        expect(store.getState().install(packageOf())).toBe('incompatible');
        expect(storage.write).not.toHaveBeenCalled();
    });
});

describe('Android mod settings entry', () => {
    it('exposes Mods on Android without enabling the desktop-only sections on Android or Mods on web', () => {
        const ids = (isAndroid: boolean) => flattenSettingsNavItems(buildSettingsNavGroups(key => key, { isElectron: false, isAndroid })).map(x => x.id);
        expect(ids(false)).not.toContain('mods');
        expect(ids(true)).toContain('mods');
        expect(ids(true)).not.toContain('sources');
        expect(getAvailableSettingsSectionIds({ isElectron: false, isAndroid: true })).toEqual(ids(true));
    });
});
