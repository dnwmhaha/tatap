/**
 * Normalises a typed phone number to +<digits>. The country code is required:
 * guessing it could send a message to a stranger.
 */
export function parsePhone(input: string): string | null {
  const compact = input
    // In "+44 (0)7700 900123" the bracketed 0 is only dialled inside the country.
    .replace(/^(\s*(?:\+|00).*?)\(0\)/, '$1')
    .replace(/[\s().\-\u2010-\u2015]/g, '')
    .replace(/^00/, '+');
  return /^\+[1-9]\d{6,14}$/.test(compact) ? compact : null;
}

export function parseEmail(input: string): string | null {
  const email = input.trim();
  return /^[^\s@,;?&]+@[^\s@,;?&]+\.[^\s@,;?&]+$/.test(email) ? email : null;
}

export function parseHandle(input: string): string | null {
  const handle = input.trim().replace(/^@/, '').toLowerCase();
  return /^[a-z0-9_]{3,20}$/.test(handle) ? handle : null;
}
