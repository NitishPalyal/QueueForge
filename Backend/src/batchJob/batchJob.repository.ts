import { prisma } from "../config/config.database.ts";
import { Status } from "../../generated/prisma/client.ts";
import type { BatchCreateInput } from "../../generated/prisma/models.ts";

export async function findAll(userId: string, limit: number, skip: number) {
  const where = { userId };
  const [batches, totalBatches] = await Promise.all([
    prisma.batch.findMany({
      where,
      skip,
      take: limit,
      orderBy: { createdAt: "desc" },
    }),
    prisma.batch.count({ where }),
  ]);

  return { batches, totalBatches };
}

export async function findById(id: string, userId: string) {
  return await prisma.batch.findUnique({
    where: { id, userId },
  });
}

export async function create(data: BatchCreateInput) {
  return await prisma.batch.create({
    data,
  });
}

export async function deleteBatch(id: string, userId: string) {
  await prisma.batch.deleteMany({
    where: { id, userId },
  });
}

export async function setStatusActive(id: string) {
  await prisma.batch.update({
    where: { id },
    data: {
      status: Status.active,
    },
  });
}

export async function setStatusCompleted(id: string) {
  await prisma.batch.update({
    where: { id },
    data: {
      status: Status.completed,
      completedAt: new Date(),
    },
  });
}
export async function setStatusFailed(id: string) {
  await prisma.batch.update({
    where: { id },
    data: {
      status: Status.failed,
    },
  });
}
