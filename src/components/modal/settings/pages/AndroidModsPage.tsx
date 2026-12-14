import React, { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { isCapacitorAndroid } from '@/platform/runtime';
import { ANDROID_MOD_MAX_ARCHIVE_BYTES, AndroidModImportError, parseAndroidLyricModZip, type AndroidModImportErrorCode } from '@/mods/android/modPackage';
import { isAndroidModEnabled, useAndroidModsStore, type AndroidModChange, type InstalledAndroidMod } from '@/mods/android/modStore';
import ConfirmDialog from '../../../shared/ConfirmDialog';
import { Button, Group, Row, option, useSettingsKitTheme, type SettingsGroupDef } from '../kit';
import { AndroidSourceGroup, SOURCE_OPTION } from './AndroidSourceGroup';

// Data ZIPs and verified source modules have distinct loaders and approvals.

const MODS: SettingsGroupDef = { id: 'androidLyricMods', titleKey: 'mods.android.title', available: isCapacitorAndroid };
const IMPORT = option(MODS, 'androidLyricModImport', 'mods.android.install');
export const ANDROID_MOD_OPTIONS = [SOURCE_OPTION, IMPORT];

type Notice = AndroidModChange | AndroidModImportErrorCode | 'readError';
type Pending = { kind: 'enable' | 'uninstall'; entry: InstalledAndroidMod };

const AndroidModsPage: React.FC = () => {
    const { t } = useTranslation();
    const { isDaylight } = useSettingsKitTheme();
    const installed = useAndroidModsStore(state => state.installed);
    const input = useRef<HTMLInputElement>(null);
    const [busy, setBusy] = useState(false);
    const [notice, setNotice] = useState<Notice | null>(null);
    const [pending, setPending] = useState<Pending | null>(null);

    const importZip = async (file: File) => {
        if (file.size > ANDROID_MOD_MAX_ARCHIVE_BYTES) {
            setNotice('tooLarge');
            return;
        }
        setBusy(true);
        setNotice(null);
        try {
            const mod = parseAndroidLyricModZip(new Uint8Array(await file.arrayBuffer()));
            setNotice(useAndroidModsStore.getState().install(mod));
        } catch (error) {
            setNotice(error instanceof AndroidModImportError ? error.code : 'readError');
        } finally {
            setBusy(false);
        }
    };

    const confirm = () => {
        if (!pending) return;
        const store = useAndroidModsStore.getState();
        setNotice(pending.kind === 'enable' ? store.setEnabled(pending.entry, true) : store.uninstall(pending.entry));
        setPending(null);
    };

    return (
        <>
            <AndroidSourceGroup />
            <Group def={MODS}>
                <Row option={IMPORT} hint={t('mods.android.installHint')}>
                    <input
                        type="file"
                        accept=".zip,application/zip"
                        className="hidden"
                        ref={input}
                        onChange={event => {
                            const file = event.currentTarget.files?.item(0);
                            event.currentTarget.value = '';
                            if (file) void importZip(file);
                        }}
                    />
                    <Button disabled={busy} onClick={() => { input.current?.click(); }}>
                        {t('mods.android.chooseZip')}
                    </Button>
                </Row>
                {notice !== null && <Row sub notice={t(`mods.android.result.${notice}`)} />}
                {installed.length === 0 && <Row sub notice={t('mods.android.empty')} />}
                {installed.map(entry => {
                    const enabled = isAndroidModEnabled(entry);
                    return (
                        <Row key={entry.mod.id} label={entry.mod.name} hint={`${entry.mod.id} · ${entry.mod.version}`}>
                            <div className="flex flex-wrap justify-end gap-2">
                                <Button
                                    disabled={busy}
                                    onClick={() => {
                                        if (enabled) setNotice(useAndroidModsStore.getState().setEnabled(entry, false));
                                        else setPending({ kind: 'enable', entry });
                                    }}
                                >
                                    {t(enabled ? 'mods.android.disable' : 'mods.android.enable')}
                                </Button>
                                <Button variant="quiet" disabled={busy} onClick={() => setPending({ kind: 'uninstall', entry })}>
                                    {t('mods.android.uninstall')}
                                </Button>
                            </div>
                        </Row>
                    );
                })}
            </Group>
            <ConfirmDialog
                isOpen={pending !== null}
                isDaylight={isDaylight}
                title={t(pending?.kind === 'uninstall' ? 'mods.android.uninstall' : 'mods.android.enable')}
                description={t(pending?.kind === 'uninstall' ? 'mods.android.uninstallConfirm' : 'mods.android.enableConfirm', {
                    name: pending?.entry.mod.name ?? '',
                    version: pending?.entry.mod.version ?? '',
                    id: pending?.entry.mod.id ?? '',
                })}
                confirmText={t(pending?.kind === 'uninstall' ? 'mods.android.uninstall' : 'mods.android.enable')}
                confirmVariant={pending?.kind === 'uninstall' ? 'danger' : 'primary'}
                onConfirm={confirm}
                onClose={() => setPending(null)}
            />
        </>
    );
};

export default AndroidModsPage;
