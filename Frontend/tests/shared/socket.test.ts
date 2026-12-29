import { beforeEach, describe, expect, it, vi } from "vitest";
import { getSocket } from "../../src/shared/lib/socket";
import { queryClient } from "../../src/shared/lib/queryClient";
import type { SocketJobUpdateEvent } from "../../src/shared/types/api";

const socketListeners = vi.hoisted(
  () => new Map<string, (event: unknown) => void>(),
);

vi.mock("socket.io-client", () => ({
  io: vi.fn(() => ({
    on: vi.fn((event: string, handler: (event: unknown) => void) => {
      socketListeners.set(event, handler);
    }),
    connect: vi.fn(),
    disconnect: vi.fn(),
  })),
}));

describe("job status socket updates", () => {
  beforeEach(() => {
    queryClient.clear();
    socketListeners.clear();
  });

  it("updates and refreshes the child jobs in an open batch detail", () => {
    const queryKey = ["batch", "detail", "batch-1"];
    queryClient.setQueryData(queryKey, {
      batchjobs: [{ id: "job-1", status: "pending" }],
    });

    getSocket();
    const event: SocketJobUpdateEvent = {
      jobId: "job-1",
      batchId: "batch-1",
      status: 1,
      message: "Job started",
      queue: "aiQueue",
      type: "ai-response",
      timestamp: Date.now(),
    };
    socketListeners.get("job-update")?.(event);

    expect(queryClient.getQueryData(queryKey)).toEqual({
      batchjobs: [{ id: "job-1", status: "active" }],
    });
    expect(queryClient.getQueryState(queryKey)?.isInvalidated).toBe(true);
  });
});
