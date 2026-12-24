import MailComposer from "nodemailer/lib/mail-composer/index.js";
import gmail from "./mail.config.ts";
import configKeys from "../../config/config.keys.ts";
import { mailQueue } from "./mail.queue.ts";
import { logger } from "../../shared/logger.ts";
import type { MailQueuePayload, SendmailOptions } from "./mail.types.ts";

// SEND EMAIL //
export async function sendEmailService({
  to,
  subject,
  html,
  text,
}: SendmailOptions) {
  const mimeMessage = await new MailComposer({
    from: configKeys.GOOGLE_USER,
    to,
    subject,
    html,
    ...(text !== undefined ? { text } : {}),
  })
    .compile()
    .build();
  const raw = mimeMessage.toString("base64url");

  const response = await gmail.users.messages.send({
    userId: "me",
    requestBody: { raw },
  });

  return response.data;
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
          ...(payload.text !== undefined ? { text: payload.text } : {}),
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
