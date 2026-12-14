import { checkExternalWebSourceModule } from '@/services/onlineMusic/web/externalWebSources';
import { registerFoliumWebSource } from '@/services/onlineMusic/web/foliumWebSource';
import { WEB_SOURCES } from '@/services/onlineMusic/web/index';
import { createAndroidSource } from './localSource';
import { ANDROID_SOURCE, verifyRelease } from './release';
import { createSourceFetch, sourceApiBase } from './transport';

// Only the app-pinned web.mjs is accepted. It calls fetch directly, so give this module a private binding without
// changing global fetch. This is not a sandbox: any new release requires review before its hash can be pinned.
const importRelease = async (code: string, request: ReturnType<typeof createSourceFetch>): Promise<unknown> => {
    await verifyRelease(new TextEncoder().encode(code).buffer);
    const binding = 'let fetch; export function bindAndroidFetch(request) { fetch = request; }\n';
    const url = URL.createObjectURL(new Blob([binding, code], { type: 'text/javascript' }));
    try {
        const module: unknown = await import(/* @vite-ignore */ url);
        if (!module || typeof module !== 'object' || !('bindAndroidFetch' in module)
            || typeof module.bindAndroidFetch !== 'function') throw new Error('Source binding unavailable');
        const bind = module.bindAndroidFetch as (fetcher: typeof request) => void;
        bind(request);
        return module;
    } finally {
        URL.revokeObjectURL(url);
    }
};

/** Registers the verified package under the previous short id so the source can resume its own session. */
export const activateRelease = async (code: string): Promise<() => void> => {
    const controller = new AbortController();
    const { signal } = controller;
    const apiBase = sourceApiBase(String(import.meta.env.VITE_NETEASE_API_BASE || ''));
    const loaded = await importRelease(code, createSourceFetch(apiBase, signal));
    const module = checkExternalWebSourceModule(loaded, new Set(WEB_SOURCES.map(source => source.id)));
    if (typeof module === 'string' || module.manifest.id !== ANDROID_SOURCE.awesome
        || module.manifest.version !== ANDROID_SOURCE.version || module.manifest.sources.length !== 1
        || module.manifest.sources[0].id !== ANDROID_SOURCE.sourceId) throw new Error('Unexpected source');
    try {
        const ids = registerFoliumWebSource({
            package: module,
            lifetime: signal,
            create: env => createAndroidSource(module, { ...env, web: { apiBase } }, signal),
        });
        if (ids.length !== 1 || ids[0] !== ANDROID_SOURCE.sourceId) throw new Error('Source did not register');
    } catch (error) {
        controller.abort();
        throw error;
    }
    return () => { controller.abort(); };
};
