import type { Prisma, PrismaClient, ReportPhase } from "@prisma/client";
import { prisma } from "../db/client";

export type UploadDbClient = PrismaClient | Prisma.TransactionClient;

export const uploadRepository = {
  findBookingForPhotoUpload(db: UploadDbClient = prisma, bookingId: number) {
    return db.booking.findUnique({
      where: { id: bookingId },
      select: {
        id: true,
        status: true,
        renterId: true,
        item: {
          select: {
            ownerId: true,
          },
        },
        conditionReports: {
          select: {
            phase: true,
          },
        },
      },
    });
  },

  countPendingUploadsForBookingPhase(
    db: UploadDbClient = prisma,
    params: { bookingId: number; phase: ReportPhase; now: Date },
  ) {
    return db.conditionPhotoUpload.count({
      where: {
        bookingId: params.bookingId,
        phase: params.phase,
        attachedReportId: null,
        expiresAt: { gt: params.now },
      },
    });
  },

  countRecentUploadsByUser(
    db: UploadDbClient = prisma,
    params: { uploaderId: number; since: Date },
  ) {
    return db.conditionPhotoUpload.count({
      where: {
        uploaderId: params.uploaderId,
        createdAt: { gte: params.since },
      },
    });
  },

  createConditionPhotoUpload(
    db: UploadDbClient = prisma,
    data: {
      filename: string;
      uploaderId: number;
      bookingId: number;
      phase: ReportPhase;
      mimeType: string;
      sizeBytes: number;
      capturedAt: Date;
      expiresAt: Date;
      createdAt?: Date;
    },
  ) {
    return db.conditionPhotoUpload.create({
      data: {
        filename: data.filename,
        uploaderId: data.uploaderId,
        bookingId: data.bookingId,
        phase: data.phase,
        mimeType: data.mimeType,
        sizeBytes: data.sizeBytes,
        capturedAt: data.capturedAt,
        expiresAt: data.expiresAt,
        ...(data.createdAt ? { createdAt: data.createdAt } : {}),
      },
      select: {
        id: true,
        filename: true,
        bookingId: true,
        phase: true,
        mimeType: true,
        sizeBytes: true,
        capturedAt: true,
        expiresAt: true,
      },
    });
  },

  findConditionPhotoByFilename(db: UploadDbClient = prisma, filename: string) {
    return db.conditionPhotoUpload.findUnique({
      where: { filename },
      select: {
        id: true,
        filename: true,
        uploaderId: true,
        bookingId: true,
        phase: true,
        mimeType: true,
        attachedReportId: true,
        expiresAt: true,
        booking: {
          select: {
            id: true,
            renterId: true,
            item: {
              select: {
                ownerId: true,
              },
            },
          },
        },
      },
    });
  },

  async attachConditionPhotos(
    tx: Prisma.TransactionClient,
    params: {
      filenames: readonly string[];
      bookingId: number;
      phase: ReportPhase;
      uploaderId: number;
      reportId: number;
      now: Date;
    },
  ): Promise<number> {
    if (params.filenames.length === 0) {
      return 0;
    }

    const result = await tx.conditionPhotoUpload.updateMany({
      where: {
        filename: { in: [...params.filenames] },
        bookingId: params.bookingId,
        phase: params.phase,
        uploaderId: params.uploaderId,
        attachedReportId: null,
        expiresAt: { gt: params.now },
      },
      data: {
        attachedReportId: params.reportId,
        attachedAt: params.now,
      },
    });

    return result.count;
  },

  findExpiredPendingUploads(
    db: UploadDbClient = prisma,
    params: { now: Date; limit: number },
  ) {
    return db.conditionPhotoUpload.findMany({
      where: {
        attachedReportId: null,
        expiresAt: { lte: params.now },
      },
      orderBy: { expiresAt: "asc" },
      take: params.limit,
      select: {
        id: true,
        filename: true,
      },
    });
  },

  async deleteExpiredPendingUploadInTx(
    tx: Prisma.TransactionClient,
    params: { id: number; now: Date },
  ): Promise<number> {
    const result = await tx.conditionPhotoUpload.deleteMany({
      where: {
        id: params.id,
        attachedReportId: null,
        expiresAt: { lte: params.now },
      },
    });

    return result.count;
  },
};
