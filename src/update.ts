// Startup check for a newer GitHub Release. No react-native imports, so scripts/check.mjs can test it.
const REPO = 'MuraFederico/JpWriting';

// Inlined at build time by the release workflow (the release tag); absent in dev builds and on the web,
// which is redeployed on every push and so always current.
export const VERSION: string | undefined = process.env.EXPO_PUBLIC_APP_VERSION;

const parts = (v: string) => v.replace(/^v/, '').split('.').map((n) => parseInt(n, 10) || 0);

// Is version a newer than b? "1.10.0" > "1.9.2", "v1.2.0" == "1.2.0".
export function newer(a: string, b: string): boolean {
  const [x, y] = [parts(a), parts(b)];
  for (let i = 0; i < Math.max(x.length, y.length); i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) > (y[i] ?? 0);
  return false;
}

export type Update = { version: string; url: string };

// The latest release if it's newer than this build, with the download for this platform (falls back to the release
// page while its files are still being built). Any failure (offline, rate limit) just means no banner.
export async function checkForUpdate(os: string): Promise<Update | null> {
  if (!VERSION || (os !== 'android' && os !== 'ios')) return null;
  try {
    const r = await fetch(`https://api.github.com/repos/${REPO}/releases/latest`, { headers: { Accept: 'application/vnd.github+json' } });
    if (!r.ok) return null;
    const rel = await r.json();
    if (typeof rel?.tag_name !== 'string' || !newer(rel.tag_name, VERSION)) return null;
    const ext = os === 'android' ? '.apk' : '.ipa';
    const asset = (rel.assets ?? []).find((a: { name?: string }) => a.name?.endsWith(ext));
    return { version: rel.tag_name, url: asset?.browser_download_url ?? rel.html_url };
  } catch {
    return null;
  }
}
