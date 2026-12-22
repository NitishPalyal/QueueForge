import { randomUUID } from "node:crypto";
import gmail from "./mail.config.ts";
import configKeys from "../../config/config.keys.ts";
import { mailQueue } from "./mail.queue.ts";
import { logger } from "../../shared/logger.ts";
import type { MailQueuePayload, SendmailOptions } from "./mail.types.ts";

function encodeHeader(value: string, headerName: string): string {
  if (/[\r\n]/.test(value)) {
    throw new Error(`${headerName} cannot contain line breaks`);
  }

  if (/^[\x00-\x7F]*$/.test(value)) return value;

  return `=?UTF-8?B?${Buffer.from(value, "utf8").toString("base64")}?=`;
}

function encodeMimeContent(value: string): string {
  const encoded = Buffer.from(value, "utf8").toString("base64");
  return encoded.match(/.{1,76}/g)?.join("\r\n") ?? "";
}

function createMimeMessage({ to, subject, html, text }: SendmailOptions): string {
  const from = encodeHeader(configKeys.GOOGLE_USER, "From");
  const recipient = encodeHeader(to, "To");
  const encodedSubject = encodeHeader(subject, "Subject");
  const headers = [
    `From: ${from}`,
    `To: ${recipient}`,
    `Subject: ${encodedSubject}`,
    "MIME-Version: 1.0",
  ];

  if (text !== undefined) {
    const boundary = `queueforge-${randomUUID()}`;
    headers.push(
      `Content-Type: multipart/alternative; boundary="${boundary}"`,
      "",
      `--${boundary}`,
      "Content-Type: text/plain; charset=UTF-8",
      "Content-Transfer-Encoding: base64",
      "",
      encodeMimeContent(text),
      `--${boundary}`,
      "Content-Type: text/html; charset=UTF-8",
      "Content-Transfer-Encoding: base64",
      "",
      encodeMimeContent(html),
      `--${boundary}--`,
    );
  } else {
    headers.push(
      "Content-Type: text/html; charset=UTF-8",
      "Content-Transfer-Encoding: base64",
      "",
      encodeMimeContent(html),
    );
  }

  return `${headers.join("\r\n")}\r\n`;
}

// SEND EMAIL //
export async function sendEmailService({
  to,
  subject,
  html,
  text,
}: SendmailOptions) {
  try {
    const raw = Buffer.from(
      createMimeMessage({
        to,
        subject,
        html,
        ...(text !== undefined ? { text } : {}),
      }),
      "utf8",
    ).toString("base64url");

    const response = await gmail.users.messages.send({
      userId: "me",
      requestBody: { raw },
    });

    return response.data;
  } catch (error) {
    logger.error("Error in sendEmailService", "mail.service", error);
    throw error;
  }
}

// ADD JOB IN MAIL QUEUE//
export async function addJobInMailQueueService({
  payload,
  jobId,
  batchId,
  isLastStep,
  priority,
}: MailQueuePayload) {
  try {
    await mailQueue.add(
      "send-email",
      {
        jobData: {
          to: payload.to,
          subject: payload.subject,
          html: payload.html,
        },
        jobId,
        batchId,
        isLastStep,
      },
      {
        jobId,
        backoff: { type: "exponential", delay: 3000 },
        attempts: 3,
        ...(priority !== undefined ? { priority } : {}),
      },
    );
  } catch (error) {
    logger.error("Error in addJobInMailQueueService", "mail.service", error);
    throw error;
  }
}
