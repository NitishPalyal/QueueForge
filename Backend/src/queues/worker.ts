import { mailWorker } from "./mail/mail.worker.ts";
import { aiWorker } from "./ai/ai.worker.ts";
import { imageWorker } from "./image/image.worker.ts";

/** Close the workers when the API process is shutting down. */
export async function closeWorkers(): Promise<void> {
  await Promise.all([mailWorker.close(), aiWorker.close(), imageWorker.close()]);
}
