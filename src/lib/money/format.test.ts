import { describe, expect, it } from "vitest";
import { bpsToPercent, formatPaise, formatSignedPaise, paiseToRupeeDecimal } from "./format";

describe("formatPaise", () => {
  it("shows whole rupees without decimals", () => {
    expect(formatPaise("49900")).toBe("₹499");
    expect(formatPaise("0")).toBe("₹0");
  });
  it("shows paise when there are any", () => {
    expect(formatPaise("49950")).toBe("₹499.50");
    expect(formatPaise("5")).toBe("₹0.05");
  });
  it("groups digits the Indian way and never loses precision", () => {
    expect(formatPaise("1000000000")).toBe("₹1,00,00,000");
    expect(formatPaise("123456789012345678901")).toBe("₹12,34,56,78,90,12,34,56,789.01");
  });
  it("says Free for zero when asked", () => {
    expect(formatPaise("0", { free: true })).toBe("Free");
    expect(formatPaise("100", { free: true })).toBe("₹1");
  });
  it("rejects anything that is not a whole number of paise", () => {
    expect(() => formatPaise("12.5")).toThrow();
    expect(() => formatPaise("--5")).toThrow();
    expect(() => formatPaise("-")).toThrow();
    expect(() => formatPaise("")).toThrow();
    expect(() => formatPaise("1e3")).toThrow();
  });
  it("shows a minus sign for negative amounts instead of throwing", () => {
    expect(formatPaise("-5000")).toBe("-₹50");
    expect(formatPaise("-123400")).toBe("-₹1,234");
    expect(formatPaise("-5")).toBe("-₹0.05");
    expect(formatPaise("-0")).toBe("₹0");
  });
});

describe("paiseToRupeeDecimal", () => {
  it("gives a plain decimal with two places", () => {
    expect(paiseToRupeeDecimal("49950")).toBe("499.50");
    expect(paiseToRupeeDecimal("49900")).toBe("499.00");
    expect(paiseToRupeeDecimal("5")).toBe("0.05");
    expect(paiseToRupeeDecimal("0")).toBe("0.00");
    expect(paiseToRupeeDecimal("123456789012345678901")).toBe("1234567890123456789.01");
  });
  it("rejects anything that is not paise", () => {
    expect(() => paiseToRupeeDecimal("1.5")).toThrow();
  });
});

describe("formatSignedPaise", () => {
  it("shows a debit with a minus sign and a credit as it is", () => {
    expect(formatSignedPaise("-49950")).toBe("-₹499.50");
    expect(formatSignedPaise("49950")).toBe("₹499.50");
    expect(formatSignedPaise("0")).toBe("₹0");
    expect(formatSignedPaise("-0")).toBe("₹0");
  });
  it("still refuses what is not a whole number of paise", () => {
    expect(() => formatSignedPaise("--5")).toThrow();
    expect(() => formatSignedPaise("1.5")).toThrow();
  });
});

describe("bpsToPercent", () => {
  it("shows basis points as a percentage", () => {
    expect(bpsToPercent(2000)).toBe("20");
    expect(bpsToPercent(1250)).toBe("12.5");
    expect(bpsToPercent(5)).toBe("0.05");
    expect(bpsToPercent("1000")).toBe("10");
  });
});
