import { describe, expect, it } from "vitest";
import { amountInWords, divRound, formatINR, formatScaled, groupIndian, parseDecimal, trimDecimal } from "@/lib/money";

describe("parseDecimal", () => {
  it.each([["12.50", 2, 1250n], ["0.1", 2, 10n], ["7", 3, 7000n], ["1.500", 2, 150n], [" 3 ", 2, 300n]])("parses %s at scale %i", (input, scale, expected) => {
    expect(parseDecimal(input, scale)).toBe(expected);
  });
  it.each(["", "-1", "1.234", "1e3", "abc", "1,000", ".5", "1.", "NaN", "Infinity", "٣"])("rejects %j", (input) => {
    expect(parseDecimal(input, 2)).toBeNull();
  });
  it("adds 0.1 and 0.2 exactly", () => {
    expect(parseDecimal("0.1", 2)! + parseDecimal("0.2", 2)!).toBe(parseDecimal("0.3", 2));
  });
});

describe("divRound", () => {
  it.each([[5n, 2n, 3n], [4n, 2n, 2n], [1n, 3n, 0n], [2n, 3n, 1n], [-5n, 2n, -3n], [0n, 7n, 0n]])("%s / %s rounds to %s", (a, b, expected) => {
    expect(divRound(a, b)).toBe(expected);
  });
  it("refuses a zero denominator", () => expect(() => divRound(1n, 0n)).toThrow(RangeError));
});

describe("formatting", () => {
  it.each([["0", "0"], ["999", "999"], ["1000", "1,000"], ["100000", "1,00,000"], ["12345678", "1,23,45,678"], ["1234567890", "1,23,45,67,890"]])("groups %s as %s", (input, expected) => {
    expect(groupIndian(input)).toBe(expected);
  });
  it("formats rupees from paise and decimal strings", () => {
    expect(formatINR(12_345_600n)).toBe("₹1,23,456.00");
    expect(formatINR("1234.5")).toBe("₹1,234.50");
    expect(formatINR(-49n)).toBe("-₹0.49");
    expect(formatINR("249.00", { trimPaise: true })).toBe("₹249");
    expect(() => formatINR("oops")).toThrow(RangeError);
  });
  it("formats scaled values and trims zeros", () => {
    expect(formatScaled(5n, 2)).toBe("0.05");
    expect(formatScaled(-105n, 2)).toBe("-1.05");
    expect(trimDecimal("18.00")).toBe("18");
    expect(trimDecimal("2.50")).toBe("2.5");
    expect(trimDecimal("100")).toBe("100");
  });
});

describe("amountInWords", () => {
  it.each([
    [0n, "Rupees Zero Only"],
    [100n, "Rupee One Only"],
    [1n, "Rupees Zero and One Paisa Only"],
    [2_100n, "Rupees Twenty One Only"],
    [11_500_075n, "Rupees One Lakh Fifteen Thousand and Seventy Five Paise Only"],
    [1_23_45_678_90n, "Rupees One Crore Twenty Three Lakh Forty Five Thousand Six Hundred Seventy Eight and Ninety Paise Only"],
    [100_00_00_000_00n, "Rupees One Hundred Crore Only"],
  ])("%s paise", (paise, expected) => expect(amountInWords(paise)).toBe(expected));
});
