import { create } from 'zustand';

// One local approval covers one exact source file. The stored copy is checked again before every activation.
export type SourceFailure = 'download' | 'invalid' | 'storage' | 'activation';
export type SourceStatus = 'absent' | 'disabled' | 'enabled' | 'broken';
type Stop = () => void;
export interface SourceHost {
    size: number;
    available(): boolean;
    read(): string | null;
    save(record: string | null): void;
    setDisabled(disabled: boolean): void;
    download(): Promise<ArrayBuffer>;
    verify(bytes: ArrayBuffer): Promise<string>;
    activate(code: string): Promise<Stop>;
}

interface SourceManager {
    status: SourceStatus;
    busy: boolean;
    error: SourceFailure | null;
    restore: () => Promise<boolean>;
    install: (file?: File) => Promise<boolean>;
    enable: () => Promise<boolean>;
    disable: () => Promise<boolean>;
    uninstall: () => Promise<boolean>;
}

// The file and its enabled flag are written together. Sign-in data belongs to the source and is never removed here.
export const createAndroidSourceManager = (host: SourceHost) => create<SourceManager>()((set, get) => {
    let stop: Stop | undefined;
    type Action = 'restore' | 'install' | 'enable' | 'disable' | 'uninstall';
    const run = async (action: Action, file?: File): Promise<boolean> => {
        const { status, busy } = get();
        if (!host.available() || busy) return false;
        if (action === 'restore' && status !== 'absent') return false;
        if (action === 'enable' && status !== 'disabled') return false;
        if (action === 'disable' && status !== 'enabled') return false;
        if (action === 'install' && status !== 'absent' && status !== 'broken') return false;
        let error: SourceFailure = 'storage';
        set({ busy: true, error: null });
        try {
            if (action === 'uninstall') {
                host.save(null);
                stop?.();
                stop = undefined;
                host.setDisabled(false);
                set({ status: 'absent' });
                return true;
            }
            let bytes: ArrayBuffer;
            let enabled = action !== 'disable';
            if (action === 'install') {
                if (file && file.size !== host.size) {
                    set({ error: 'invalid' });
                    return false;
                }
                error = 'download';
                bytes = await (file ? file.arrayBuffer() : host.download());
            } else {
                const record = host.read();
                if (record === null && action === 'restore') return true;
                error = 'invalid';
                const saved: unknown = JSON.parse(record ?? 'null');
                if (!saved || typeof saved !== 'object' || !('enabled' in saved) || typeof saved.enabled !== 'boolean'
                    || !('code' in saved) || typeof saved.code !== 'string') throw new Error('Invalid source record');
                if (action === 'restore') {
                    enabled = saved.enabled;
                    // The lyric fallback can start while the package is being verified. Honour an opt-out immediately.
                    if (!enabled) host.setDisabled(true);
                }
                bytes = new TextEncoder().encode(saved.code).buffer;
            }
            error = 'invalid';
            const code = await host.verify(bytes);
            error = 'activation';
            const next = enabled ? await host.activate(code) : undefined;
            if (action !== 'restore') {
                error = 'storage';
                try {
                    host.save(JSON.stringify({ enabled, code }));
                } catch (cause) {
                    next?.();
                    throw cause;
                }
            }
            if (enabled || action !== 'restore') host.setDisabled(!enabled);
            stop?.();
            stop = next;
            set({ status: enabled ? 'enabled' : 'disabled' });
            return true;
        } catch {
            set({ error, status: action === 'restore' ? 'broken' : status });
            return false;
        } finally {
            set({ busy: false });
        }
    };
    return {
        status: 'absent', busy: false, error: null,
        restore: () => run('restore'),
        install: file => run('install', file),
        enable: () => run('enable'),
        disable: () => run('disable'),
        uninstall: () => run('uninstall'),
    };
});
