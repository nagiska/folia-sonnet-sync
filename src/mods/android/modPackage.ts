import { unzipSync } from 'fflate';

// Android community packages are only data for the host lyric renderer. They never become files, URLs or executable modules.

export const ANDROID_MOD_FORMAT = 'folia-android-lyrics-v1';
export const ANDROID_MOD_MAX_ARCHIVE_BYTES = 32 * 1024;
const MAX_JSON_BYTES = 4096;
const ID = /^[a-z0-9][a-z0-9-]{0,39}$/;
const VERSION = /^(0|[1-9]\d{0,4})\.(0|[1-9]\d{0,4})\.(0|[1-9]\d{0,4})$/;
// Invisible controls can misrepresent the package name in the approval prompt.
const hasTextControls = (value: string): boolean => Array.from(value).some(char => {
    const code = char.charCodeAt(0);
    return code < 32 || (code >= 127 && code <= 159) || (code >= 0x202a && code <= 0x202e)
        || (code >= 0x2066 && code <= 0x2069);
});

export interface AndroidLyricAnimation {
    readonly effect: 'aurora';
    readonly hue: number;
    readonly sweep: number;
    readonly glowPx: number;
    readonly liftPx: number;
}

export interface AndroidLyricMod {
    readonly format: typeof ANDROID_MOD_FORMAT;
    readonly id: string;
    readonly name: string;
    readonly version: string;
    readonly animation: AndroidLyricAnimation;
}

export type AndroidModImportErrorCode = 'tooLarge' | 'invalidZip' | 'incompatible';

export class AndroidModImportError extends Error {
    constructor(readonly code: AndroidModImportErrorCode) {
        super(code);
        this.name = 'AndroidModImportError';
    }
}

const isRecord = (value: unknown): value is Record<string, unknown> => (
    typeof value === 'object' && value !== null && !Array.isArray(value)
);

const hasKeys = (value: Record<string, unknown>, keys: readonly string[]): boolean => (
    Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key))
);

const validName = (value: unknown): value is string => (
    typeof value === 'string' && value.length <= 80 && value.trim().length > 0 && !hasTextControls(value)
);

const integerWithin = (value: unknown, max: number): value is number => (
    typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= max
);

const decodeAnimation = (value: unknown): AndroidLyricAnimation | null => {
    if (!isRecord(value) || !hasKeys(value, ['effect', 'hue', 'sweep', 'glowPx', 'liftPx'])) return null;
    const { effect, hue, sweep, glowPx, liftPx } = value;
    return effect === 'aurora' && integerWithin(hue, 359) && integerWithin(sweep, 360)
        && integerWithin(glowPx, 24) && integerWithin(liftPx, 6)
        ? { effect, hue, sweep, glowPx, liftPx }
        : null;
};

const decodeManifest = (value: unknown): Omit<AndroidLyricMod, 'animation'> | null => {
    if (!isRecord(value) || !hasKeys(value, ['format', 'id', 'name', 'version'])) return null;
    const { format, id, name, version } = value;
    return format === ANDROID_MOD_FORMAT && typeof id === 'string' && ID.test(id)
        && validName(name) && typeof version === 'string' && VERSION.test(version)
        ? { format, id, name: name.trim(), version }
        : null;
};

/** Revalidate saved state as strictly as a new installation, and copy only the supported fields. */
export const decodeAndroidLyricMod = (value: unknown): AndroidLyricMod | null => {
    if (!isRecord(value) || !hasKeys(value, ['format', 'id', 'name', 'version', 'animation'])) return null;
    const { animation: animationValue, ...manifestValue } = value;
    const manifest = decodeManifest(manifestValue);
    const animation = decodeAnimation(animationValue);
    return manifest && animation ? { ...manifest, animation } : null;
};

const parseJson = (entry: Uint8Array): unknown => JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(entry));

/** Inspect the ZIP directory before inflating. Only two small root JSON entries are accepted. */
export const parseAndroidLyricModZip = (bytes: Uint8Array): AndroidLyricMod => {
    if (bytes.byteLength > ANDROID_MOD_MAX_ARCHIVE_BYTES) throw new AndroidModImportError('tooLarge');
    try {
        const sizes = new Map<string, number>();
        unzipSync(bytes, {
            filter: ({ name, size, originalSize, compression }) => {
                if ((name !== 'mod.json' && name !== 'animation.json') || sizes.has(name)
                    || (compression !== 0 && compression !== 8)) throw new AndroidModImportError('incompatible');
                if (size <= 0 || size > bytes.byteLength || originalSize <= 0 || originalSize > MAX_JSON_BYTES) {
                    throw new AndroidModImportError(originalSize > MAX_JSON_BYTES ? 'tooLarge' : 'invalidZip');
                }
                sizes.set(name, originalSize);
                return false;
            },
        });
        // The first pass does not inflate anything; the directory is untrusted until all entries have passed.
        if (sizes.size !== 2) throw new AndroidModImportError('incompatible');
        const files: Partial<Record<string, Uint8Array>> = unzipSync(bytes);
        const { 'mod.json': metadata, 'animation.json': data } = files;
        if (!metadata || !data || metadata.byteLength !== sizes.get('mod.json')
            || data.byteLength !== sizes.get('animation.json')) throw new AndroidModImportError('invalidZip');
        const manifest = decodeManifest(parseJson(metadata));
        const animation = decodeAnimation(parseJson(data));
        if (!manifest || !animation) throw new AndroidModImportError('incompatible');
        return { ...manifest, animation };
    } catch (error) {
        if (error instanceof AndroidModImportError) throw error;
        throw new AndroidModImportError('invalidZip');
    }
};
