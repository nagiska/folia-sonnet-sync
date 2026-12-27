import { registerPlugin } from '@capacitor/core';
import { isCapacitorAndroid } from '../../platform/runtime';
import { triggerBlobDownload } from '../../services/lyricExport/lyricExportFiles';
import { sanitizeDownloadFileName } from '../../utils/downloadFileName';

// 外部文件和当前歌曲共用另存入口，取消选择不算写入失败。
const lyricFile = registerPlugin<{
    save(options: { name: string; content: string }): Promise<{ saved: boolean }>;
}>('FoliaLyricFile');

export async function saveFiaFile(content: string, name: string): Promise<boolean> {
    if (isCapacitorAndroid()) {
        const result = await lyricFile.save({ name: sanitizeDownloadFileName(name, 'lyrics.fia'), content });
        return result.saved;
    }
    triggerBlobDownload(new Blob([content], { type: 'application/json;charset=utf-8' }), name);
    return true;
}
