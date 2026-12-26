import { afterEach, describe, expect, it, vi } from "vitest";
import { logger } from "../../src/shared/logger.ts";

afterEach(() => vi.restoreAllMocks());

describe("logger", () => {
  it("writes a timestamp, level, context, and readable message", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

    logger.warn("Queue is busy", "ai.worker");

    const line = String(warn.mock.calls[0]?.[0]);
    expect(line).toMatch(
      /^\d{4}-\d{2}-\d{2}T.*Z WARN \[ai\.worker\] Queue is busy$/,
    );
  });

  it("redacts bearer tokens and nested secret values in warning data", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

    logger.warn("Request failed", "api", {
      authorization: "Bearer top-secret-token",
      nested: [
        {
          refresh_token: "refresh-secret",
          application_key: "application-secret",
          databaseUrl: "postgres://db-secret",
          requestBody: "private-body",
          prompt: "private-prompt",
          note: "Bearer inline-secret eyJabcdefghijk.abcdefghijk.abcdefghijk AIzaSyA12345678901234567890",
        },
      ],
    });

    const output = JSON.stringify(warn.mock.calls);
    expect(output).toContain("[REDACTED]");
    expect(output).not.toContain("top-secret-token");
    expect(output).not.toContain("refresh-secret");
    expect(output).not.toContain("application-secret");
    expect(output).not.toContain("db-secret");
    expect(output).not.toContain("private-body");
    expect(output).not.toContain("private-prompt");
    expect(output).not.toContain("inline-secret");
    expect(output).not.toContain("eyJabcdefghijk");
    expect(output).not.toContain("AIzaSyA12345678901234567890");
  });

  it("sanitizes Error objects passed to warn", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

    logger.warn("Model request failed", "ai.service", {
      error: new Error("Provider rejected Bearer model-secret"),
    });

    const output = JSON.stringify(warn.mock.calls);
    expect(output).toContain("Provider rejected");
    expect(output).not.toContain("model-secret");
  });

  it("sanitizes Error objects and keeps production diagnostics", () => {
    const errorOutput = vi.spyOn(console, "error").mockImplementation(() => {});
    const error = Object.assign(new Error("Gmail request failed"), {
      code: "ENOTFOUND",
      response: {
        status: 503,
        data: {
          error: { message: "Provider unavailable" },
          access_token: "hidden",
        },
      },
    });

    logger.error("Email send failed", "mail.worker", error);

    const output = JSON.stringify(errorOutput.mock.calls);
    expect(output).toContain("Gmail request failed");
    expect(output).toContain("ENOTFOUND");
    expect(output).toContain("503");
    expect(output).toContain("Provider unavailable");
    expect(output).toContain("stack");
    expect(output).not.toContain("hidden");
  });

  it("redacts credentials embedded in message text", () => {
    const errorOutput = vi.spyOn(console, "error").mockImplementation(() => {});

    logger.error("API error: password=hunter2", "auth");

    expect(JSON.stringify(errorOutput.mock.calls)).not.toContain("hunter2");
  });
});
