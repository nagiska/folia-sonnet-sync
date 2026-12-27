import React from 'react';
import { CalendarDays, Map as MapIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { GridViewTab } from './GridViewTabs';

// 手机没有悬停提示。在线页签保留文字，日推和地图沿用当前列表的打开动作。
type Props = {
    tabs: GridViewTab[];
    label?: string;
    isDaylight: boolean;
    onOpenMap?: () => void;
    mapLabel?: string;
    onOpenDaily?: () => void;
};

export function AndroidOnlineTabs({ tabs, label, isDaylight, onOpenMap, mapLabel, onOpenDaily }: Props) {
    const { t } = useTranslation();
    const surface = isDaylight ? 'bg-white/90 text-zinc-800 shadow-sm' : 'bg-zinc-900/90 text-zinc-100 shadow-sm';
    const selected = isDaylight ? 'bg-zinc-800 text-white' : 'bg-white text-zinc-950';
    return (
        <div data-home-online-tabs className="relative z-10 flex w-full shrink-0 flex-wrap items-center justify-center gap-[8px] px-[10px] py-[4px] text-[14px] font-semibold leading-5">
            {tabs.length > 0 && (
                <div role="tablist" aria-label={label} className={`flex max-w-full flex-wrap justify-center rounded-[22px] p-[2px] ${surface}`}>
                    {tabs.map(tab => (
                        <button key={tab.id} type="button" role="tab" data-grid-view-tab={tab.id}
                            aria-selected={Boolean(tab.active)} title={tab.title} disabled={tab.disabled}
                            className={`min-h-[40px] min-w-[44px] rounded-full px-[10px] transition-colors disabled:opacity-45 ${tab.active ? selected : ''}`}
                            onClick={() => { if (!tab.active) tab.onClick(); }}>
                            {tab.label}
                        </button>
                    ))}
                </div>
            )}
            {onOpenMap && (
                <button type="button" onClick={onOpenMap} title={mapLabel} aria-label={mapLabel}
                    className={`grid size-[42px] place-items-center rounded-full ${surface}`}>
                    <MapIcon size={19} />
                </button>
            )}
            {onOpenDaily && (
                <button type="button" onClick={onOpenDaily} data-home-daily
                    className={`flex min-h-[42px] items-center justify-center gap-[6px] rounded-full px-[14px] ${isDaylight ? 'bg-teal-800 text-white' : 'bg-teal-200 text-teal-950'}`}>
                    <CalendarDays size={18} aria-hidden />
                    {t('home.dailyRecommendations')}
                </button>
            )}
        </div>
    );
}
