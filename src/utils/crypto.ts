export async function sha256Hex(input: string): Promise<string> {
  const normalized = input.trim();
  if (!normalized) return '';
  const data = new TextEncoder().encode(normalized);
  const hashBuffer = await window.crypto.subtle.digest('SHA-256', data);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
}

export function normalizeBaseUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) return '';
  return trimmed.replace(/\/+$/, '');
}

export function buildEndpointUrl(
  baseUrl: string,
  path: string,
  token?: string
): string {
  const cleanBase = normalizeBaseUrl(baseUrl);
  if (!cleanBase) return '';
  const cleanPath = path.startsWith('/') ? path : `/${path}`;
  const full = `${cleanBase}${cleanPath}`;
  if (!token?.trim()) return full;
  const separator = full.includes('?') ? '&' : '?';
  return `${full}${separator}token=${encodeURIComponent(token.trim())}`;
}
