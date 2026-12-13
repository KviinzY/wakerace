export const APP_VERSION = '1.7.0';

export interface AppUpdateInfo {
  available: boolean;
  version: string;
  apkUrl: string | null;
  releaseUrl: string;
  notes: string;
}

export function compareSemver(a: string, b: string): number {
  const parse = (v: string) =>
    v
      .replace(/^v/i, '')
      .split('-')[0]
      .split('.')
      .map((n) => parseInt(n, 10) || 0);
  const pa = parse(a);
  const pb = parse(b);
  const len = Math.max(pa.length, pb.length, 3);
  for (let i = 0; i < len; i++) {
    const x = pa[i] ?? 0;
    const y = pb[i] ?? 0;
    if (x > y) return 1;
    if (x < y) return -1;
  }
  return 0;
}

export async function checkForAppUpdate(): Promise<AppUpdateInfo | null> {
  try {
    const res = await fetch('https://api.github.com/repos/KviinzY/wakerace/releases/latest', {
      cache: 'no-store',
      headers: { Accept: 'application/vnd.github+json' },
    });
    if (!res.ok) return null;
    const data = await res.json();
    const tag: string = data.tag_name || '';
    const releaseUrl: string =
      data.html_url || 'https://github.com/KviinzY/wakerace/releases/latest';
    const assets: Array<{ name?: string; browser_download_url?: string }> = Array.isArray(
      data.assets
    )
      ? data.assets
      : [];
    const apk = assets.find((a) => (a.name || '').toLowerCase().endsWith('.apk'));
    const apkUrl = apk?.browser_download_url || null;
    const available = Boolean(tag && compareSemver(tag, APP_VERSION) > 0 && apkUrl);

    return {
      available,
      version: tag.replace(/^v/i, ''),
      apkUrl,
      releaseUrl,
      notes: data.body || '',
    };
  } catch {
    return null;
  }
}
