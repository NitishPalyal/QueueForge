import { describe, expect, it } from "vitest";
import { formatBenchmarkNumber } from "../../src/features/benchmarks/components/benchmarkFormat";

describe("formatBenchmarkNumber", () => {
  it("formats finite values with one decimal place", () => {
    expect(formatBenchmarkNumber(12.567)).toBe("12.6");
    expect(formatBenchmarkNumber(45)).toBe("45.0");
    expect(formatBenchmarkNumber(8)).toBe("8.0");
  });

  it("returns an unavailable marker for missing and non-finite values", () => {
    expect(formatBenchmarkNumber(null)).toBe("—");
    expect(formatBenchmarkNumber(undefined)).toBe("—");
    expect(formatBenchmarkNumber(Number.NaN)).toBe("—");
    expect(formatBenchmarkNumber(Number.POSITIVE_INFINITY)).toBe("—");
  });
});
