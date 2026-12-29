import type { Fils } from '../types/hisaab';

export const FILS_PER_AED = 100;

/**
 * Ensures a value is a safe integer representing fils.
 * Throws if a float, NaN, or Infinity is ever passed.
 */
export function assertFils(value: number, label = 'amountFils'): Fils {
  if (!Number.isSafeInteger(value)) {
    throw new Error(`${label} must be an integer number of fils, got: ${value}`);
  }
  return value;
}

/**
 * Converts a whole AED integer to fils without floating-point arithmetic.
 */
export function aedToFils(wholeAed: number): Fils {
  assertFils(wholeAed, 'wholeAed');
  return assertFils(wholeAed * FILS_PER_AED, 'aedToFils');
}

/**
 * Parses a decimal AED string (e.g. "120", "120.5", "120.50", "0.05")
 * into integer fils using pure string manipulation (zero floating-point math).
 * Returns null if the string is not a valid non-negative AED amount.
 */
export function parseAedToFils(input: string): Fils | null {
  const cleaned = input.trim().replace(/^AED\s*/i, '').replace(/,/g, '');
  if (!cleaned) return null;

  const match = /^(\d+)(?:\.(\d{0,2}))?$/.exec(cleaned);
  if (!match) return null;

  const wholePart = Number.parseInt(match[1], 10);
  const fracRaw = match[2] ?? '';
  const fracPart =
    fracRaw.length === 0
      ? 0
      : fracRaw.length === 1
        ? Number.parseInt(fracRaw, 10) * 10
        : Number.parseInt(fracRaw, 10);

  const total = wholePart * FILS_PER_AED + fracPart;
  return Number.isSafeInteger(total) ? total : null;
}

export interface FormatAedOptions {
  /** Always show two decimal places even for whole AED (default: false -> "AED 80", true -> "AED 80.00") */
  alwaysShowFils?: boolean;
  /** Prefix with + or - for non-zero amounts */
  showSign?: boolean;
  /** Include "AED " currency prefix (default: true) */
  includeCurrency?: boolean;
}

/**
 * Formats integer fils into a clean AED display string without floating-point division.
 */
export function formatAed(fils: Fils, options: FormatAedOptions = {}): string {
  assertFils(fils, 'fils');
  const {
    alwaysShowFils = false,
    showSign = false,
    includeCurrency = true,
  } = options;

  const isNegative = fils < 0;
  const absFils = Math.abs(fils);
  const whole = Math.floor(absFils / FILS_PER_AED);
  const remainder = absFils % FILS_PER_AED;

  const wholeFormatted = whole.toLocaleString('en-AE');
  const decimalStr =
    alwaysShowFils || remainder !== 0
      ? `.${String(remainder).padStart(2, '0')}`
      : '';

  const sign = isNegative ? '-' : showSign && fils > 0 ? '+' : '';
  const currency = includeCurrency ? 'AED ' : '';

  return `${sign}${currency}${wholeFormatted}${decimalStr}`;
}

/**
 * Human-readable balance phrase paired with clear direction text:
 * +8000 -> "You get AED 80"
 * -4000 -> "You owe AED 40"
 *     0 -> "You are settled up"
 */
export function formatPersonalBalanceLabel(balanceFils: Fils): string {
  assertFils(balanceFils, 'balanceFils');
  if (balanceFils > 0) {
    return `You get ${formatAed(balanceFils)}`;
  }
  if (balanceFils < 0) {
    return `You owe ${formatAed(Math.abs(balanceFils))}`;
  }
  return 'You are settled up';
}
