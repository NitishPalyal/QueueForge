import { afterEach, describe, expect, it, vi } from "vitest";
import {
  logWorkerJobFailure,
  runWorkerEventHandler,
} from "../../src/queues/worker.utils.ts";

afterEach(() => vi.restoreAllMocks());

describe("worker error logging", () => {
  it("logs rejected asynchronous event-handler work", async () => {
    const errorOutput = vi.spyOn(console, "error").mockImplementation(() => {});

    await runWorkerEventHandler("image.worker", "active", "job-123", async () => {
      throw new Error("database unavailable");
    });

    const output = JSON.stringify(errorOutput.mock.calls);
    expect(output).toContain("active event handler failed");
    expect(output).toContain("job-123");
    expect(output).toContain("database unavailable");
  });

  it("logs queue attempt details and provider error metadata", () => {
    const errorOutput = vi.spyOn(console, "error").mockImplementation(() => {});
    const gmailError = Object.assign(new Error("Gmail API unavailable"), {
      code: "ETIMEDOUT",
      response: { status: 503, data: { error: { message: "try later" } } },
    });

    logWorkerJobFailure("mail", "mail-job-9", 2, 3, gmailError);

    const output = JSON.stringify(errorOutput.mock.calls);
    expect(output).toContain("mail job attempt failed");
    expect(output).toContain("mail-job-9");
    expect(output).toContain("ETIMEDOUT");
    expect(output).toContain("503");
    expect(output).toContain("try later");
  });
});
