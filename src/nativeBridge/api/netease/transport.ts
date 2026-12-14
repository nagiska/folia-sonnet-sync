import { requestFoliaExtension } from '@/services/foliaExtensionBridge';
import { fetchNeteaseResponse } from './http';

// Only the verified module's lexical fetch sees this address. A bridge failure must never send a session to the network.
export const BRIDGE_ORIGIN = 'https://folia-local.invalid';
export const BRIDGE_SESSION = 'folia-native-session';
export const sourceApiBase = (configured = ''): string => {
    if (!configured || configured === 'extension') return BRIDGE_ORIGIN;
    const url = new URL(configured);
    if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash) throw new Error('Invalid API base');
    return url.href.replace(/\/$/, '');
};

/** Adapt the module's web requests to the same Android API operations the built-in source used. */
export const createSourceFetch = (base: string, lifetime: AbortSignal) => {
    let registering: Promise<unknown> | undefined;
    return async (input: string, init: RequestInit = {}): Promise<Response> => {
        lifetime.throwIfAborted();
        init.signal?.throwIfAborted();
        const url = new URL(input);
        if (url.username || url.password || !url.href.startsWith(base + '/')) throw new Error('Unexpected source URL');
        if (base !== BRIDGE_ORIGIN) {
            const response = await fetchNeteaseResponse(input, init);
            lifetime.throwIfAborted();
            return new Response(await response.text(), { status: response.status });
        }
        if (url.searchParams.get('cookie') === BRIDGE_SESSION) url.searchParams.delete('cookie');
        const request = () => requestFoliaExtension({
            provider: 'netease',
            operation: url.pathname,
            path: url.pathname,
            method: init.method ?? 'GET',
            query: Object.fromEntries(url.searchParams),
            body: init.body,
            headers: Object.fromEntries(new Headers(init.headers)),
        });
        const answer = await (url.pathname === '/register/anonimous'
            ? (registering ??= request().finally(() => { registering = undefined; }))
            : request());
        lifetime.throwIfAborted();
        init.signal?.throwIfAborted();
        if (!answer || typeof answer !== 'object' || '__foliaBridgeError' in answer) throw new Error('Local source request failed');
        return new Response(JSON.stringify(answer), { headers: { 'Content-Type': 'application/json' } });
    };
};
