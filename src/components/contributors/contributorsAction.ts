import { create } from 'zustand';
import { getProjectContributors } from '../../utils/projectContributors';
import { openOutsideLink, opensThroughDesktopApp } from '../../utils/system/outsideLink';

// 命令面板和帮助页共享入口，原生应用不能在浏览器打开应用内地址。
export const hasContributors = () => getProjectContributors().length > 0;
export const useContributorsOpen = create<boolean>(() => false);

export const openContributors = () => {
    if (!hasContributors()) return;
    if (opensThroughDesktopApp()) useContributorsOpen.setState(true);
    else void openOutsideLink(new URL('?contributors', window.location.href).href);
};
