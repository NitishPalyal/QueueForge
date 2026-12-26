import { logger } from "../shared/logger.ts";

/**
 * BullMQ event listeners do not wait for promises returned by a listener.
 * Keep their async work inside this catch so failures are visible and handled.
 */
export async function runWorkerEventHandler(
  context: string,
  eventName: string,
  jobId: string | undefined,
  action: () => Promise<void>,
): Promise<void> {
  try {
    await action();
  } catch (error) {
    logger.error(`${eventName} event handler failed`, context, {
      ...(jobId ? { jobId } : {}),
      error,
    });
  }
}

export function logWorkerJobFailure(
  queueName: string,
  jobId: string,
  attempt: number,
  maxAttempts: number,
  error: unknown,
): void {
  logger.error(`${queueName} job attempt failed`, `${queueName}.worker`, {
    queue: queueName,
    jobId,
    attempt,
    maxAttempts,
    error,
  });
}

export function getWorkerErrorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  return String(error);
}
