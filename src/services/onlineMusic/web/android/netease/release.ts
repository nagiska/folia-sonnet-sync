// The Android catalog pins the web asset of the same Awesome-Folia release as the desktop recommendation.
// Desktop ZIP files need Electron. Neither a catalog response nor a selected file can change this trust root.
export const ANDROID_SOURCE = Object.freeze({
    sourceId: 'netease',
    awesome: 'folium-netease',
    version: '1.0.0',
    url: 'https://github.com/irtrdr/folium-netease/releases/download/v1.0.0/web.mjs',
    size: 141812,
    sha256: '8122325ada617ca3ff6780a9251537353b39b2403062b6284bda21738309ded4',
} as const);

export const verifyRelease = async (bytes: ArrayBuffer): Promise<string> => {
    if (bytes.byteLength !== ANDROID_SOURCE.size) throw new Error('Wrong source size');
    const code = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
    const hex = Array.from(digest, byte => byte.toString(16).padStart(2, '0')).join('');
    if (hex !== ANDROID_SOURCE.sha256) throw new Error('Wrong source digest');
    return code;
};
