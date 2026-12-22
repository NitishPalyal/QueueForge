import { beforeEach, describe, expect, it, vi } from "vitest";
import * as mailService from "../../src/queues/mail/mail.service.ts";
import configKeys from "../../src/config/config.keys.ts";
import { logger } from "../../src/shared/logger.ts";

vi.mock("../../src/queues/mail/mail.config.ts", () => ({
  default: { users: { messages: { send: vi.fn() } } },
}));

vi.mock("../../src/queues/mail/mail.queue.ts", () => ({
  mailQueue: { add: vi.fn() },
}));

// MAIL QUEUE SERVICE TESTS //
describe("mail queue service", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  // TEST FOR SENDING MIME EMAIL CONTENT THROUGH THE GMAIL API //
  it("sends email content through the Gmail API", async () => {
    const gmail = (await import("../../src/queues/mail/mail.config.ts"))
      .default;
    vi.mocked(gmail.users.messages.send).mockResolvedValue({
      data: { id: "abc" },
    } as any);

    const result = await mailService.sendEmailService({
      to: "user@example.com",
      subject: "Hello",
      html: "<p>Hello</p>",
      text: "Hello",
    });

    expect(gmail.users.messages.send).toHaveBeenCalledOnce();
    const request = vi.mocked(gmail.users.messages.send).mock.calls[0]?.[0] as
      | { userId?: string; requestBody?: { raw?: string | null } }
      | undefined;
    expect(request?.userId).toBe("me");

    const mimeMessage = Buffer.from(
      request?.requestBody?.raw ?? "",
      "base64url",
    ).toString("utf8");
    expect(mimeMessage).toContain(`From: ${configKeys.GOOGLE_USER}`);
    expect(mimeMessage).toContain("To: user@example.com");
    expect(mimeMessage).toContain("Subject: Hello");
    expect(mimeMessage).toContain("Content-Type: text/plain; charset=UTF-8");
    expect(mimeMessage).toContain("Content-Type: text/html; charset=UTF-8");
    expect(mimeMessage).toContain(Buffer.from("Hello").toString("base64"));
    expect(mimeMessage).toContain(
      Buffer.from("<p>Hello</p>").toString("base64"),
    );
    expect(result).toEqual({ id: "abc" });
  });

  it("sends HTML content when plain text is omitted", async () => {
    const gmail = (await import("../../src/queues/mail/mail.config.ts"))
      .default;
    vi.mocked(gmail.users.messages.send).mockResolvedValue({
      data: { id: "html-only" },
    } as any);

    await mailService.sendEmailService({
      to: "user@example.com",
      subject: "HTML only",
      html: "<p>HTML body</p>",
    });

    const request = vi.mocked(gmail.users.messages.send).mock.calls[0]?.[0] as
      | { requestBody?: { raw?: string | null } }
      | undefined;
    const mimeMessage = Buffer.from(
      request?.requestBody?.raw ?? "",
      "base64url",
    ).toString("utf8");
    expect(mimeMessage).toContain("Content-Type: text/html; charset=UTF-8");
    expect(mimeMessage).toContain(
      Buffer.from("<p>HTML body</p>").toString("base64"),
    );
    expect(mimeMessage).not.toContain("multipart/alternative");
  });

  it("rethrows Gmail API failures for BullMQ retries", async () => {
    const gmail = (await import("../../src/queues/mail/mail.config.ts"))
      .default;
    const apiError = new Error("Gmail API request failed");
    vi.mocked(gmail.users.messages.send).mockRejectedValue(apiError);

    await expect(
      mailService.sendEmailService({
        to: "user@example.com",
        subject: "Hello",
        html: "<p>Hello</p>",
      }),
    ).rejects.toBe(apiError);
  });

  it("logs Gmail response details in production without credentials", () => {
    const originalNodeEnv = process.env.NODE_ENV;
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    process.env.NODE_ENV = "production";

    try {
      const apiError = Object.assign(
        new Error(
          "Gmail request failed with authorization: Bearer access-secret GOOGLE_REFRESH_TOKEN=inline-secret",
        ),
        {
          code: "PERMISSION_DENIED",
          response: {
            status: 403,
            data: {
              error: {
                message: "Gmail API permission was denied",
                refresh_token: "refresh-secret",
              },
            },
          },
        },
      );

      logger.error("Email job attempt failed", "mail.worker", {
        jobId: "email-job-1",
        attempt: 2,
        error: apiError,
      });

      const loggedDetails = JSON.stringify(consoleError.mock.calls);
      expect(loggedDetails).toContain("PERMISSION_DENIED");
      expect(loggedDetails).toContain("403");
      expect(loggedDetails).toContain("Gmail API permission was denied");
      expect(loggedDetails).toContain("email-job-1");
      expect(loggedDetails).not.toContain("access-secret");
      expect(loggedDetails).not.toContain("refresh-secret");
      expect(loggedDetails).not.toContain("inline-secret");
      expect(loggedDetails).toContain("[REDACTED]");
    } finally {
      if (originalNodeEnv === undefined) {
        delete process.env.NODE_ENV;
      } else {
        process.env.NODE_ENV = originalNodeEnv;
      }
      consoleError.mockRestore();
    }
  });

  // TEST FOR ADDING MAIL JOBS TO THE QUEUE WITH PRIORITY AND METADATA //
  it("adds mail jobs to the queue with priority and metadata", async () => {
    const { mailQueue } = await import("../../src/queues/mail/mail.queue.ts");

    await mailService.addJobInMailQueueService({
      jobId: "mail-job-1",
      payload: {
        to: "user@example.com",
        subject: "Welcome",
        html: "<p>Welcome</p>",
        text: "Welcome",
      },
      batchId: "batch-1",
      isLastStep: true,
      priority: 5,
    });

    expect(mailQueue.add).toHaveBeenCalledWith(
      "send-email",
      expect.objectContaining({
        jobData: {
          to: "user@example.com",
          subject: "Welcome",
          html: "<p>Welcome</p>",
          text: "Welcome",
        },
        jobId: "mail-job-1",
        batchId: "batch-1",
        isLastStep: true,
      }),
      expect.objectContaining({
        jobId: "mail-job-1",
        attempts: 3,
        priority: 5,
      }),
    );
  });
});
