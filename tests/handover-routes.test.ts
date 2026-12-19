import { beforeEach, describe, expect, it, vi } from "vitest";
import { errorMessage } from "../src/lib/error-catalog";
import { AppError } from "../src/server/errors";
import type { BookingHandoverDetailView } from "../src/server/services/condition-report.service";

const mocks = vi.hoisted(() => ({
  getCurrentUser: vi.fn(),
  getBookingHandoverDetail: vi.fn(),
  confirmBookingPickup: vi.fn(),
  confirmBookingReturn: vi.fn(),
  saveConditionPhoto: vi.fn(),
  readConditionPhoto: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({
  getCurrentUser: mocks.getCurrentUser,
}));

vi.mock("@/server/services/condition-report.service", () => ({
  getBookingHandoverDetail: mocks.getBookingHandoverDetail,
  confirmBookingPickup: mocks.confirmBookingPickup,
  confirmBookingReturn: mocks.confirmBookingReturn,
}));

vi.mock("@/server/services/upload.service", () => ({
  saveConditionPhoto: mocks.saveConditionPhoto,
  readConditionPhoto: mocks.readConditionPhoto,
}));

import { GET as getHandover } from "../src/app/api/bookings/[id]/handover/route";
import { POST as postPickup } from "../src/app/api/bookings/[id]/pickup/route";
import { POST as postReturn } from "../src/app/api/bookings/[id]/return/route";
import { POST as postPhoto } from "../src/app/api/uploads/condition-photos/route";
import { GET as getPhoto } from "../src/app/api/uploads/condition-photos/[filename]/route";

const sampleHandover: BookingHandoverDetailView = {
  booking: {
    id: 101,
    itemId: 5,
    itemTitle: "Sony A7 III",
    categoryId: 1,
    categoryName: "Máy ảnh & Quay phim",
    ownerId: 2,
    ownerName: "Mai",
    renterId: 4,
    renterName: "An",
    startDate: "2030-07-10",
    endDate: "2030-07-12",
    days: 3,
    status: "PICKED_UP",
    totalVnd: 600_000,
    depositVnd: 19_250_000,
    heldDepositVnd: 19_250_000,
    pickupPoint: {
      id: 1,
      name: "Cổng Parabol Bách Khoa",
      address: "Số 1 Đại Cồ Việt",
      area: "Hai Bà Trưng, Hà Nội",
    },
    returnedAt: null,
    claimWindowHours: 48,
    autoReleaseDeadlineAt: null,
    pickupPoint: null,
    createdAt: "2030-07-01T00:00:00.000Z",
  },
  checklistTemplate: [{ id: 1, label: "Cảm biến", required: true }],
  pickupReport: null,
  returnReport: null,
  handoverOtc: {
    pickup: {
      issuedAt: "2030-07-01T01:00:00.000Z",
      usedAt: "2030-07-10T09:00:00.000Z",
      counterpartyCode: null,
    },
    return: {
      issuedAt: "2030-07-01T01:00:00.000Z",
      usedAt: null,
      counterpartyCode: null,
    },
  },
  canSubmitPickup: false,
  canSubmitReturn: true,
  claim: null,
  canOpenClaim: false,
};

beforeEach(() => {
  vi.clearAllMocks();
});

describe("handover & upload API routes", () => {
  it("GET /api/bookings/[id]/handover trả dữ liệu { data }", async () => {
    mocks.getCurrentUser.mockResolvedValue({ id: 4, role: "RENTER" });
    mocks.getBookingHandoverDetail.mockResolvedValue(sampleHandover);

    const res = await getHandover(new Request("http://localhost/api/bookings/101/handover"), {
      params: Promise.resolve({ id: "101" }),
    });

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ data: sampleHandover });
  });

  it("POST /api/bookings/[id]/pickup chặn JSON lỗi với ERR-USR-013 và gọi service khi hợp lệ", async () => {
    mocks.getCurrentUser.mockResolvedValue({ id: 4, role: "RENTER" });

    const invalidRes = await postPickup(
      new Request("http://localhost/api/bookings/101/pickup", {
        method: "POST",
        body: "{bad-json",
      }),
      { params: Promise.resolve({ id: "101" }) },
    );

    expect(invalidRes.status).toBe(400);
    expect(await invalidRes.json()).toEqual({
      error: errorMessage("ERR-USR-013"),
      code: "ERR-USR-013",
    });
    expect(mocks.confirmBookingPickup).not.toHaveBeenCalled();

    mocks.confirmBookingPickup.mockResolvedValue(sampleHandover);
    const validRes = await postPickup(
      new Request("http://localhost/api/bookings/101/pickup", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": "pickup-retry-1",
        },
        body: JSON.stringify({
          otcCode: "AB2K9M",
          capturedAt: "2030-07-10T09:00:00.000Z",
          entries: [],
        }),
      }),
      { params: Promise.resolve({ id: "101" }) },
    );

    expect(validRes.status).toBe(200);
    expect(await validRes.json()).toEqual({ data: sampleHandover });
    expect(mocks.confirmBookingPickup).toHaveBeenCalledWith(
      { id: 4, role: "RENTER" },
      "101",
      expect.objectContaining({ otcCode: "AB2K9M" }),
      { idempotencyKey: "pickup-retry-1" },
    );
  });

  it("POST /api/bookings/[id]/return ánh xạ lỗi AppError từ service", async () => {
    mocks.getCurrentUser.mockResolvedValue({ id: 2, role: "OWNER" });
    mocks.confirmBookingReturn.mockRejectedValue(new AppError("ERR-USR-017"));

    const res = await postReturn(
      new Request("http://localhost/api/bookings/101/return", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ capturedAt: "2030-07-12T09:00:00.000Z", entries: [] }),
      }),
      { params: Promise.resolve({ id: "101" }) },
    );

    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({
      error: errorMessage("ERR-USR-017"),
      code: "ERR-USR-017",
    });
  });

  it("POST/GET /api/uploads/condition-photos xử lý upload và trả ảnh an toàn", async () => {
    mocks.getCurrentUser.mockResolvedValue({ id: 4, role: "RENTER" });
    const form = new FormData();
    form.append("file", new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], "a.png", { type: "image/png" }));
    form.append("bookingId", "10");
    form.append("phase", "PICKUP");
    form.append("capturedAt", "2030-07-10T09:00:00.000Z");

    const saved = {
      url: "/api/uploads/condition-photos/11111111-1111-1111-1111-111111111111.png",
      filename: "11111111-1111-1111-1111-111111111111.png",
      bookingId: 10,
      phase: "PICKUP" as const,
      mimeType: "image/png" as const,
      sizeBytes: 4,
      capturedAt: "2030-07-10T09:00:00.000Z",
    };
    mocks.saveConditionPhoto.mockResolvedValue(saved);

    const uploadRes = await postPhoto(
      new Request("http://localhost/api/uploads/condition-photos", {
        method: "POST",
        body: form,
      }),
      { params: Promise.resolve({}) },
    );
    expect(uploadRes.status).toBe(200);
    expect(await uploadRes.json()).toEqual({ data: saved });
    expect(mocks.saveConditionPhoto).toHaveBeenCalledWith(
      { id: 4, role: "RENTER" },
      expect.objectContaining({ bookingId: "10", phase: "PICKUP" }),
    );

    // E4-F3-T1 (#281): chặn Content-Length vượt 5MB + overhead trước khi đọc body
    const oversizedRes = await postPhoto(
      new Request("http://localhost/api/uploads/condition-photos", {
        method: "POST",
        headers: { "content-length": String(5 * 1024 * 1024 + 100 * 1024) },
      }),
      { params: Promise.resolve({}) },
    );
    expect(oversizedRes.status).toBe(400);

    // Chặn file 5MB + 1 byte trước khi gọi service
    const over5MbForm = new FormData();
    over5MbForm.append(
      "file",
      new File([new Uint8Array(5 * 1024 * 1024 + 1)], "huge.png", { type: "image/png" }),
    );
    over5MbForm.append("bookingId", "10");
    over5MbForm.append("phase", "PICKUP");
    over5MbForm.append("capturedAt", "2030-07-10T09:00:00.000Z");
    mocks.saveConditionPhoto.mockClear();
    const over5MbRes = await postPhoto(
      new Request("http://localhost/api/uploads/condition-photos", {
        method: "POST",
        body: over5MbForm,
      }),
      { params: Promise.resolve({}) },
    );
    expect(over5MbRes.status).toBe(400);
    expect(mocks.saveConditionPhoto).not.toHaveBeenCalled();

    mocks.readConditionPhoto.mockResolvedValue({
      bytes: new Uint8Array([1, 2, 3]),
      contentType: "image/png",
    });
    const readRes = await getPhoto(
      new Request(`http://localhost/api/uploads/condition-photos/${saved.filename}`),
      { params: Promise.resolve({ filename: saved.filename }) },
    );
    expect(readRes.status).toBe(200);
    expect(readRes.headers.get("Content-Type")).toBe("image/png");
    expect(readRes.headers.get("X-Content-Type-Options")).toBe("nosniff");
  });
});
