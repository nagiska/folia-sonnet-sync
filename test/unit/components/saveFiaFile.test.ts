import { beforeEach, describe, expect, it, vi } from 'vitest';
import { saveFiaFile } from '@/components/fiaEditor/saveFiaFile';

// 原生文档写入被取消或失败时，不能再触发没有文件落地的 WebView 下载。
const bridge = vi.hoisted(() => ({ save: vi.fn(), android: vi.fn(), download: vi.fn() }));
vi.mock('@capacitor/core', () => ({ registerPlugin: () => ({ save: bridge.save }) }));
vi.mock('@/platform/runtime', () => ({ isCapacitorAndroid: bridge.android }));
vi.mock('@/services/lyricExport/lyricExportFiles', () => ({ triggerBlobDownload: bridge.download }));

describe('FIA save as', () => {
    const content = '{"title":"测试"}\n';
    beforeEach(() => {
        vi.resetAllMocks();
        bridge.android.mockReturnValue(true);
    });

    it('passes the original document text and a safe name to the Android picker', async () => {
        bridge.save.mockResolvedValue({ saved: true });
        expect(await saveFiaFile(content, 'a/b.edited.fia')).toBe(true);
        expect(bridge.save).toHaveBeenCalledWith({ name: 'a_b.edited.fia', content });
        expect(bridge.download).not.toHaveBeenCalled();
    });

    it('distinguishes cancel from write failure', async () => {
        bridge.save.mockResolvedValueOnce({ saved: false }).mockRejectedValueOnce(new Error('write failed'));
        expect(await saveFiaFile(content, 'song.fia')).toBe(false);
        await expect(saveFiaFile(content, 'song.fia')).rejects.toThrow('write failed');
        expect(bridge.download).not.toHaveBeenCalled();
    });

    it('keeps browser downloads intact', async () => {
        bridge.android.mockReturnValue(false);
        expect(await saveFiaFile(content, 'song.fia')).toBe(true);
        expect(bridge.save).not.toHaveBeenCalled();
        const [blob, name] = bridge.download.mock.calls[0];
        expect(name).toBe('song.fia');
        expect(await (blob as Blob).text()).toBe(content);
    });
});
