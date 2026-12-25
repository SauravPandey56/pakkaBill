import { isStateCode } from "./states";

const FORMAT = /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
const ALPHABET = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ";

export function gstinCheckCharacter(first14: string): string {
  let sum = 0;
  for (let i = 0; i < 14; i++) {
    const product = ALPHABET.indexOf(first14[i]!) * (i % 2 === 0 ? 1 : 2);
    sum += Math.floor(product / 36) + (product % 36);
  }
  return ALPHABET[(36 - (sum % 36)) % 36]!;
}

/** Checks structure, state code and check character. It does not look the number up on the GST portal. */
export function isValidGstin(value: string): boolean {
  return FORMAT.test(value) && isStateCode(value.slice(0, 2)) && gstinCheckCharacter(value) === value[14];
}
