/**
 * Money helpers. The API uses integer paise; people enter and read rupees.
 * Conversion works on the digits, never on floating-point values.
 */

/** Plain digits, or Indian grouping (12,34,567), with at most two decimals. */
const RUPEES_PATTERN = /^(\d+|\d{1,2}(?:,\d{2})*,\d{3})(?:\.(\d{1,2}))?$/;

/** Paise for a rupee amount typed by a person, or null when it is not a valid amount. */
export function rupeesToPaise(input: string): number | null {
  const match = RUPEES_PATTERN.exec(input.trim());
  if (!match) return null;
  const [, rupees, fraction = ''] = match;
  const paise = Number(`${rupees.replace(/,/g, '')}${fraction.padEnd(2, '0')}`);
  return Number.isSafeInteger(paise) ? paise : null;
}

/** e.g. 12345678 → "₹1,23,456.78". */
export function formatPaise(paise: number): string {
  const digits = String(Math.abs(Math.trunc(paise))).padStart(3, '0');
  const rupees = digits.slice(0, -2);
  const head = rupees.slice(0, -3).replace(/\B(?=(\d{2})+$)/g, ',');
  const grouped = head ? `${head},${rupees.slice(-3)}` : rupees;
  return `${paise < 0 ? '-' : ''}₹${grouped}.${digits.slice(-2)}`;
}
