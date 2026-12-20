/**
 * Escapes untrusted strings (user display names, emails, cloud town names, dynamic logs)
 * before interpolating them into HTML templates / innerHTML.
 */
export function escapeHtml(value: unknown): string {
  const s = value == null ? '' : String(value);
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Only allows http(s) image URLs for external avatars (blocks javascript:, data:, vbscript:).
 */
export function sanitizeImageUrl(url: string | null | undefined): string {
  if (!url) return '';
  const trimmed = url.trim();
  if (/^https?:\/\//i.test(trimmed)) {
    return escapeHtml(trimmed);
  }
  return '';
}
