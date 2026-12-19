import { beforeEach, describe, expect, it, vi } from "vitest";
import { errorMessage } from "../src/lib/error-catalog";
import {
  parseCreateReviewInput,
  parseTargetUserId,
  REVIEW_COMMENT_MAX_LENGTH,
} from "../src/lib/validation/review";
import { AppError, ForbiddenError, unauthorized } from "../src/server/errors";
import type {
  BookingReviewStatusView,
  CreatedReviewView,
  UserReviewSummaryView,
} from "../src/server/services/review.service";

const mocks = vi.hoisted(() => ({
  getCurrentUser: vi.fn(),
  createBookingReview: vi.fn(),
  getBookingReviewStatus: vi.fn(),
  getUserReviewSummary: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({
  getCurrentUser: mocks.getCurrentUser,
}));

vi.mock("@/server/services/review.service", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("../src/server/services/review.service")>();
  return {
    ...actual,
    createBookingReview: mocks.createBookingReview,
    getBookingReviewStatus: mocks.getBookingReviewStatus,
    getUserReviewSummary: mocks.getUserReviewSummary,
  };
});

import { POST as createReviewRoute } from "../src/app/api/bookings/[id]/reviews/route";
import { GET as getReviewStatusRoute } from "../src/app/api/bookings/[id]/review-status/route";
import { GET as getUserReviewSummaryRoute } from "../src/app/api/users/[id]/review-summary/route";
import { isBookingEligibleForReview } from "../src/server/services/review.service";

const paramsCtx = (id: string) => ({ params: Promise.resolve({ id }) });

const jsonRequest = (url: string, body: string) =>
  new Request(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body,
  });

beforeEach(() => {
  vi.clearAllMocks();
});

describe("US-015 (#312): Validation đánh giá hai chiều và quy tắc quyết toán", () => {
  it("chấp nhận rating nguyên 1..5 và chuẩn hóa comment (trim, rỗng -> null, tối đa 500 ký tự)", () => {
    for (const rating of [1, 2, 3, 4, 5]) {
      expect(parseCreateReviewInput({ rating })).toEqual({ rating, comment: null });
    }
    expect(parseCreateReviewInput({ rating: 5, comment: null })).toEqual({
      rating: 5,
      comment: null,
    });
    expect(parseCreateReviewInput({ rating: 4, comment: "   " })).toEqual({
      rating: 4,
      comment: null,
    });
    expect(
      parseCreateReviewInput({
        rating: 5,
        comment: "  Thiết bị sạch, giao đúng hẹn.  ",
      }),
    ).toEqual({
      rating: 5,
      comment: "Thiết bị sạch, giao đúng hẹn.",
    });
    const maxComment = "a".repeat(REVIEW_COMMENT_MAX_LENGTH);
    expect(
      parseCreateReviewInput({ rating: 5, comment: `  ${maxComment}  ` }),
    ).toEqual({
      rating: 5,
      comment: maxComment,
    });
  });

  it.each([
    0,
    6,
    -1,
    3.5,
    4.99,
    "5",
    null,
    undefined,
    true,
    Number.NaN,
    Number.POSITIVE_INFINITY,
  ])("AC-015-06: từ chối rating không hợp lệ %j bằng 400 ERR-USR-005", (badRating) => {
    try {
      parseCreateReviewInput({ rating: badRating });
      expect.unreachable("Phải ném AppError ERR-USR-005");
    } catch (error) {
      expect(error).toBeInstanceOf(AppError);
      expect((error as AppError).code).toBe("ERR-USR-005");
      expect((error as AppError).status).toBe(400);
    }
  });

  it("AC-015-06: từ chối comment vượt quá 500 ký tự hoặc sai kiểu bằng 400 ERR-USR-005", () => {
    for (const badComment of ["x".repeat(REVIEW_COMMENT_MAX_LENGTH + 1), 123, {}, []]) {
      try {
        parseCreateReviewInput({ rating: 5, comment: badComment });
        expect.unreachable("Phải ném AppError ERR-USR-005");
      } catch (error) {
        expect(error).toBeInstanceOf(AppError);
        expect((error as AppError).code).toBe("ERR-USR-005");
        expect((error as AppError).status).toBe(400);
      }
    }
  });

  it.each([
    { rating: 5, targetId: 99 },
    { rating: 5, authorId: 1 },
    { rating: 5, revieweeId: 2 },
    { rating: 5, bookingId: 10 },
    { rating: 5, extra: "unexpected" },
  ])("AC-015-05: từ chối payload chèn trường lạ / giả mạo danh tính %j", (payload) => {
    try {
      parseCreateReviewInput(payload);
      expect.unreachable("Phải ném AppError ERR-USR-005");
    } catch (error) {
      expect(error).toBeInstanceOf(AppError);
      expect((error as AppError).code).toBe("ERR-USR-005");
      expect((error as AppError).status).toBe(400);
    }
  });

  it.each([null, undefined, [], "abc", 123])(
    "từ chối body không phải JSON object %j bằng 400 ERR-USR-005",
    (badBody) => {
      try {
        parseCreateReviewInput(badBody);
        expect.unreachable("Phải ném AppError ERR-USR-005");
      } catch (error) {
        expect(error).toBeInstanceOf(AppError);
        expect((error as AppError).code).toBe("ERR-USR-005");
        expect((error as AppError).status).toBe(400);
      }
    },
  );

  it("parseTargetUserId chấp nhận số nguyên dương và trả 404 ERR-USR-004 cho id sai", () => {
    expect(parseTargetUserId(7)).toBe(7);
    expect(parseTargetUserId("42")).toBe(42);
    for (const badId of ["0", "-5", "1.5", "abc", "", null, undefined]) {
      try {
        parseTargetUserId(badId);
        expect.unreachable("Phải ném AppError ERR-USR-004");
      } catch (error) {
        expect(error).toBeInstanceOf(AppError);
        expect((error as AppError).code).toBe("ERR-USR-004");
        expect((error as AppError).status).toBe(404);
      }
    }
  });

  it("isBookingEligibleForReview chỉ cho phép CLOSED/RESOLVED không còn claim mở và số dư cọc = 0", () => {
    expect(
      isBookingEligibleForReview({
        status: "CLOSED",
        claims: [],
        ledgerEntries: [
          { type: "DEPOSIT_HELD", amountVnd: 1_000_000 },
          { type: "RELEASE", amountVnd: 1_000_000 },
        ],
      }),
    ).toBe(true);

    expect(
      isBookingEligibleForReview({
        status: "CLOSED",
        claims: [],
        ledgerEntries: [],
      }),
    ).toBe(true);

    expect(
      isBookingEligibleForReview({
        status: "RESOLVED",
        claims: [{ status: "RESOLVED" }],
        ledgerEntries: [
          { type: "DEPOSIT_HELD", amountVnd: 1_000_000 },
          { type: "DEDUCT", amountVnd: 400_000 },
          { type: "RELEASE", amountVnd: 600_000 },
        ],
      }),
    ).toBe(true);

    for (const status of [
      "REQUESTED",
      "DEPOSIT_HELD",
      "APPROVED",
      "PICKED_UP",
      "RETURN_PENDING",
      "RETURNED",
      "DISPUTED",
      "CANCELLED",
    ] as const) {
      expect(
        isBookingEligibleForReview({
          status,
          claims: [],
          ledgerEntries: [],
        }),
      ).toBe(false);
    }

    expect(
      isBookingEligibleForReview({
        status: "CLOSED",
        claims: [{ status: "OPEN" }],
        ledgerEntries: [],
      }),
    ).toBe(false);

    expect(
      isBookingEligibleForReview({
        status: "RESOLVED",
        claims: [{ status: "UNDER_REVIEW" }],
        ledgerEntries: [],
      }),
    ).toBe(false);

    expect(
      isBookingEligibleForReview({
        status: "CLOSED",
        claims: [],
        ledgerEntries: [{ type: "DEPOSIT_HELD", amountVnd: 500_000 }],
      }),
    ).toBe(false);
  });
});

describe("POST /api/bookings/[id]/reviews route", () => {
  it("trả 201 Created với envelope { data } khi gửi đánh giá thành công", async () => {
    const created: CreatedReviewView = {
      id: 42,
      bookingId: 107,
      rating: 5,
      comment: "Thiết bị đúng mô tả, giao trả đúng hẹn.",
      createdAt: "2026-12-19T08:00:00.000Z",
    };
    mocks.getCurrentUser.mockResolvedValue({ id: 4, role: "RENTER" });
    mocks.createBookingReview.mockResolvedValue(created);

    const res = await createReviewRoute(
      jsonRequest(
        "http://localhost/api/bookings/107/reviews",
        JSON.stringify({
          rating: 5,
          comment: "Thiết bị đúng mô tả, giao trả đúng hẹn.",
        }),
      ),
      paramsCtx("107"),
    );

    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({ data: created });
    expect(mocks.createBookingReview).toHaveBeenCalledWith(
      { id: 4, role: "RENTER" },
      "107",
      { rating: 5, comment: "Thiết bị đúng mô tả, giao trả đúng hẹn." },
    );
  });

  it("trả 400 ERR-USR-005 khi JSON lỗi cú pháp trước khi gọi service", async () => {
    mocks.getCurrentUser.mockResolvedValue({ id: 4, role: "RENTER" });

    const res = await createReviewRoute(
      jsonRequest("http://localhost/api/bookings/107/reviews", "{invalid"),
      paramsCtx("107"),
    );

    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({
      error: errorMessage("ERR-USR-005", ["Thông tin đánh giá"]),
      code: "ERR-USR-005",
    });
    expect(mocks.createBookingReview).not.toHaveBeenCalled();
  });

  it.each([
    [null, unauthorized(), 401, "ERR-SYS-003"],
    [{ id: 1, role: "ADMIN" }, new ForbiddenError(), 403, "ERR-USR-008"],
    [{ id: 4, role: "RENTER" }, new AppError("ERR-USR-011"), 403, "ERR-USR-011"],
    [{ id: 4, role: "RENTER" }, new AppError("ERR-USR-004"), 404, "ERR-USR-004"],
    [{ id: 4, role: "RENTER" }, new AppError("ERR-USR-026"), 409, "ERR-USR-026"],
    [{ id: 4, role: "RENTER" }, new AppError("ERR-USR-027"), 409, "ERR-USR-027"],
  ] as const)(
    "ánh xạ đúng mã lỗi %s -> HTTP %s (%s)",
    async (actor, err, expectedStatus, expectedCode) => {
      mocks.getCurrentUser.mockResolvedValue(actor);
      mocks.createBookingReview.mockRejectedValue(err);

      const res = await createReviewRoute(
        jsonRequest(
          "http://localhost/api/bookings/107/reviews",
          JSON.stringify({ rating: 5 }),
        ),
        paramsCtx("107"),
      );

      expect(res.status).toBe(expectedStatus);
      expect(await res.json()).toEqual({
        error: errorMessage(expectedCode),
        code: expectedCode,
      });
    },
  );
});

describe("GET /api/bookings/[id]/review-status route", () => {
  it("trả 200 { data } trạng thái đánh giá của người gọi", async () => {
    const statusView: BookingReviewStatusView = {
      bookingId: 107,
      canReview: true,
      hasReviewed: false,
      ineligibleReason: null,
    };
    mocks.getCurrentUser.mockResolvedValue({ id: 4, role: "RENTER" });
    mocks.getBookingReviewStatus.mockResolvedValue(statusView);

    const res = await getReviewStatusRoute(
      new Request("http://localhost/api/bookings/107/review-status"),
      paramsCtx("107"),
    );

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ data: statusView });
    expect(mocks.getBookingReviewStatus).toHaveBeenCalledWith(
      { id: 4, role: "RENTER" },
      "107",
    );
  });

  it("trả 401/403 đúng mã khi người gọi không hợp lệ", async () => {
    mocks.getCurrentUser.mockResolvedValue(null);
    mocks.getBookingReviewStatus.mockRejectedValue(unauthorized());

    const unauth = await getReviewStatusRoute(
      new Request("http://localhost/api/bookings/107/review-status"),
      paramsCtx("107"),
    );
    expect(unauth.status).toBe(401);
    expect(await unauth.json()).toMatchObject({ code: "ERR-SYS-003" });

    mocks.getCurrentUser.mockResolvedValue({ id: 1, role: "ADMIN" });
    mocks.getBookingReviewStatus.mockRejectedValue(new ForbiddenError());

    const forbidden = await getReviewStatusRoute(
      new Request("http://localhost/api/bookings/107/review-status"),
      paramsCtx("107"),
    );
    expect(forbidden.status).toBe(403);
    expect(await forbidden.json()).toMatchObject({ code: "ERR-USR-008" });
  });
});

describe("GET /api/users/[id]/review-summary route", () => {
  it("trả 200 { data } chỉ gồm targetUserId, averageRating, reviewCount", async () => {
    const summary: UserReviewSummaryView = {
      targetUserId: 7,
      averageRating: 4.5,
      reviewCount: 2,
    };
    mocks.getCurrentUser.mockResolvedValue({ id: 4, role: "RENTER" });
    mocks.getUserReviewSummary.mockResolvedValue(summary);

    const res = await getUserReviewSummaryRoute(
      new Request("http://localhost/api/users/7/review-summary"),
      paramsCtx("7"),
    );

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ data: summary });
    expect(mocks.getUserReviewSummary).toHaveBeenCalledWith(
      { id: 4, role: "RENTER" },
      "7",
    );
  });

  it.each([
    [null, unauthorized(), 401, "ERR-SYS-003"],
    [{ id: 9, role: "RENTER" }, new ForbiddenError(), 403, "ERR-USR-008"],
    [{ id: 9, role: "RENTER" }, new AppError("ERR-USR-011"), 403, "ERR-USR-011"],
    [{ id: 9, role: "RENTER" }, new AppError("ERR-USR-004"), 404, "ERR-USR-004"],
  ] as const)(
    "từ chối truy cập tổng hợp hồ sơ không hợp lệ (%s -> %s)",
    async (actor, err, expectedStatus, expectedCode) => {
      mocks.getCurrentUser.mockResolvedValue(actor);
      mocks.getUserReviewSummary.mockRejectedValue(err);

      const res = await getUserReviewSummaryRoute(
        new Request("http://localhost/api/users/7/review-summary"),
        paramsCtx("7"),
      );

      expect(res.status).toBe(expectedStatus);
      expect(await res.json()).toEqual({
        error: errorMessage(expectedCode),
        code: expectedCode,
      });
    },
  );
});
