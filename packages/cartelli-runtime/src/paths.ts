const WINDOWS_SHARE_PREFIX = '\\\\192.168.0.58\\shares';
const MAC_SHARE_PREFIX = '/Volumes/shares';

const CARTELLI_PATH_SETTING_KEYS = [
  'logos_folder',
  'images_folder',
  'fonts_folder',
  'output_folder',
] as const;

export type CartelliPathSettingKey = (typeof CARTELLI_PATH_SETTING_KEYS)[number];

function isWindowsPlatform(platform: NodeJS.Platform | string): boolean {
  return platform === 'win32';
}

function isMacPlatform(platform: NodeJS.Platform | string): boolean {
  return platform === 'darwin';
}

function uncRest(value: string): string | null {
  const normalized = value.replace(/^\/\/192\.168\.0\.58\/shares/iu, WINDOWS_SHARE_PREFIX);
  if (normalized.toLowerCase() === WINDOWS_SHARE_PREFIX.toLowerCase()) return '';
  const prefix = `${WINDOWS_SHARE_PREFIX}\\`;
  if (!normalized.toLowerCase().startsWith(prefix.toLowerCase())) return null;
  return normalized.slice(prefix.length);
}

function macRest(value: string): string | null {
  if (value === MAC_SHARE_PREFIX) return '';
  const prefix = `${MAC_SHARE_PREFIX}/`;
  if (!value.startsWith(prefix)) return null;
  return value.slice(prefix.length);
}

export function resolveCartelliPath(
  value: string,
  platform: NodeJS.Platform | string = process.platform,
): string {
  const trimmed = value.trim();
  if (trimmed.length === 0) return value;

  if (isMacPlatform(platform)) {
    const rest = uncRest(trimmed);
    if (rest !== null)
      return rest.length === 0
        ? MAC_SHARE_PREFIX
        : `${MAC_SHARE_PREFIX}/${rest.replaceAll('\\', '/')}`;
  }

  if (isWindowsPlatform(platform)) {
    const rest = macRest(trimmed);
    if (rest !== null) {
      return rest.length === 0
        ? WINDOWS_SHARE_PREFIX
        : `${WINDOWS_SHARE_PREFIX}\\${rest.replaceAll('/', '\\')}`;
    }
  }

  return value;
}

export function resolveCartelliSettingsPaths(
  settings: Record<string, string>,
  platform: NodeJS.Platform | string = process.platform,
): Record<string, string> {
  const out = { ...settings };
  for (const key of CARTELLI_PATH_SETTING_KEYS) {
    const value = out[key];
    if (value !== undefined) out[key] = resolveCartelliPath(value, platform);
  }
  return out;
}
