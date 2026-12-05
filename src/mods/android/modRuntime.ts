import { isCapacitorAndroid } from '@/platform/runtime';
import { useVisualizerSettingsStore } from '@/stores/useVisualizerSettingsStore';
import { DEFAULT_VISUALIZER_MODE } from '@/types/visualizerModes';
import { foliumVisualizerMode, visualizersRegistry } from '../folium/registries/visualizers';
import type { FoliumRegistryHandle } from '../folium/contract';
import { restoreSavedFoliumSelections } from '../runtime/missingEntries';
import { mountAndroidAurora } from './auroraRenderer';
import { isAndroidModEnabled, useAndroidModsStore } from './modStore';

// Android uses the host's existing visualizer registry, without starting the desktop code loader.

const ownerOf = (id: string): string => `android-${id}`;
const STYLE_ID = 'lyrics';
let stopRuntime: (() => void) | undefined;

export const startAndroidLyricMods = (): void => {
    if (!isCapacitorAndroid() || stopRuntime) return;
    const handles = new Map<string, FoliumRegistryHandle>();
    const reconcile = () => {
        const enabled = useAndroidModsStore.getState().installed.filter(isAndroidModEnabled);
        const ids = new Set(enabled.map(({ mod }) => mod.id));
        const store = useVisualizerSettingsStore.getState();
        for (const [id, handle] of handles) {
            if (ids.has(id)) continue;
            handle.unregister();
            handles.delete(id);
            if (store.visualizerMode === foliumVisualizerMode(handle.id)) {
                store.handleSetVisualizerMode(DEFAULT_VISUALIZER_MODE, { notify: false, preserveRandom: true });
            }
        }
        for (const { mod } of enabled) {
            if (handles.has(mod.id)) continue;
            const handle = visualizersRegistry.register(ownerOf(mod.id), {
                id: STYLE_ID,
                label: { en: mod.name, 'zh-CN': mod.name },
                mount: (container, ctx) => mountAndroidAurora(container, ctx, mod.animation),
            });
            handles.set(mod.id, handle);
        }
    };
    reconcile();
    restoreSavedFoliumSelections();
    const unsubscribe = useAndroidModsStore.subscribe(reconcile);
    stopRuntime = () => {
        unsubscribe();
        for (const handle of handles.values()) handle.unregister();
        stopRuntime = undefined;
    };
};

if (import.meta.hot) {
    import.meta.hot.dispose(() => { stopRuntime?.(); });
}
