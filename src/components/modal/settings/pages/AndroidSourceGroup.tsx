import React, { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { isCapacitorAndroid } from '@/platform/runtime';
import { ANDROID_SOURCE, useAndroidSourceStore } from '@/services/onlineMusic/web/android/sourceStore';
import ConfirmDialog from '../../../shared/ConfirmDialog';
import { Button, Group, Row, option, useSettingsKitTheme, type SettingsGroupDef } from '../kit';

// The same pinned release is available offline by file when the phone cannot reach GitHub.
const SOURCES: SettingsGroupDef = { id: 'androidSources', titleKey: 'androidSources.title', available: isCapacitorAndroid };
export const SOURCE_OPTION = option(SOURCES, 'androidSourceInstall', 'androidSources.name');
type Pending = { action: 'install'; file?: File } | { action: 'enable' | 'uninstall' };

export const AndroidSourceGroup: React.FC = () => {
    const { t } = useTranslation();
    const { isDaylight } = useSettingsKitTheme();
    const input = useRef<HTMLInputElement>(null);
    const [pending, setPending] = useState<Pending | null>(null);
    const { status, busy, error, install, enable, disable, uninstall } = useAndroidSourceStore();
    const confirm = () => {
        if (!pending) return;
        if (pending.action === 'install') void install(pending.file);
        else if (pending.action === 'enable') void enable();
        else void uninstall();
        setPending(null);
    };
    const removing = pending?.action === 'uninstall';
    const installable = status === 'absent' || status === 'broken';
    const actionLabel = removing ? t('mods.android.uninstall')
        : pending?.action === 'enable' ? t('mods.android.enable')
            : pending?.action === 'install' && pending.file ? t('androidSources.installFile') : t('externalSources.installAction');
    return (
        <Group def={SOURCES}>
            <Row option={SOURCE_OPTION} tag={t('externalSources.thirdPartyTag')}
                hint={`${ANDROID_SOURCE.awesome} · ${ANDROID_SOURCE.version} · ${t(`androidSources.status.${status}`)}`}
                note={t('androidSources.trust')}>
                <div className="flex flex-wrap justify-end gap-2">
                    {installable ? (
                        <>
                            <Button disabled={busy} onClick={() => { setPending({ action: 'install' }); }}>
                                {t('externalSources.installAction')}
                            </Button>
                            <input type="file" className="hidden" ref={input} onChange={event => {
                                const file = event.currentTarget.files?.item(0);
                                event.currentTarget.value = '';
                                if (file) setPending({ action: 'install', file });
                            }} />
                            <Button variant="quiet" disabled={busy} onClick={() => { input.current?.click(); }}>
                                {t('androidSources.chooseFile')}
                            </Button>
                        </>
                    ) : (
                        <Button disabled={busy} onClick={() => {
                            if (status === 'enabled') void disable();
                            else setPending({ action: 'enable' });
                        }}>
                            {t(status === 'enabled' ? 'mods.android.disable' : 'mods.android.enable')}
                        </Button>
                    )}
                    {status !== 'absent' && (
                        <Button disabled={busy} variant="quiet" onClick={() => { setPending({ action: 'uninstall' }); }}>
                            {t('mods.android.uninstall')}
                        </Button>
                    )}
                </div>
            </Row>
            {busy && <Row sub notice={t('androidSources.busy')} />}
            {error && <Row sub notice={t(`androidSources.error.${error}`)} />}
            <Row label={t('androidSources.archive')} hint={t('androidSources.desktopOnly')} />
            <ConfirmDialog isOpen={pending !== null} isDaylight={isDaylight}
                title={t('androidSources.name')}
                description={removing ? t('androidSources.remove') : t('androidSources.trust')}
                confirmVariant={removing ? 'danger' : 'primary'} confirmText={actionLabel}
                onClose={() => { setPending(null); }} onConfirm={confirm} />
        </Group>
    );
};
