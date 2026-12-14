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

const ONES = [
  '', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve',
  'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen',
];
const TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];

/** Words for a whole number in the Indian system (lakh, crore). */
function numberInWords(value: number): string {
  if (value < 20) return ONES[value];
  if (value < 100) return [TENS[Math.floor(value / 10)], ONES[value % 10]].filter(Boolean).join('-');
  for (const [size, name] of [[10_000_000, 'crore'], [100_000, 'lakh'], [1000, 'thousand'], [100, 'hundred']] as const) {
    if (value >= size) {
      return [numberInWords(Math.floor(value / size)), name, numberInWords(value % size)].filter(Boolean).join(' ');
    }
  }
  return '';
}

/** e.g. 150050 → "Rupees one thousand five hundred and fifty paise only", to confirm an amount. */
export function paiseInWords(paise: number): string {
  const total = Math.abs(Math.trunc(paise));
  const rupees = Math.floor(total / 100);
  const fraction = total % 100;
  const parts = [
    rupees > 0 || fraction === 0 ? `rupees ${numberInWords(rupees) || 'zero'}` : '',
    fraction > 0 ? `${numberInWords(fraction)} paise` : '',
  ].filter(Boolean).join(' and ');
  return `${parts.charAt(0).toUpperCase()}${parts.slice(1)} only`;
}
