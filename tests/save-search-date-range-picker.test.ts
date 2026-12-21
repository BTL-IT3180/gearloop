import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { DateRangePicker } from "@/components/ui/date-range-picker";
import { SaveSearchAlertCard } from "@/features/items/SaveSearchAlertCard";
import {
  buildCalendarMonth,
  formatMonthHeading,
  getLocalTodayIso,
  isPastDate,
  isoToDmy,
  parseDmyToIso,
  shiftYearMonth,
  validateDateRangeInput,
} from "@/lib/date-range";

describe("date-range utilities (E5-F3-T1 #426)", () => {
  it("định dạng và phân tích dd/mm/yyyy không phụ thuộc locale", () => {
    expect(isoToDmy("2026-12-25")).toBe("25/12/2026");
    expect(isoToDmy("2026-01-05")).toBe("05/01/2026");
    expect(isoToDmy("")).toBe("");
    expect(isoToDmy("2026-02-30")).toBe("");

    expect(parseDmyToIso("25/12/2026")).toBe("2026-12-25");
    expect(parseDmyToIso("29/02/2028")).toBe("2028-02-29");
    expect(parseDmyToIso("29/02/2026")).toBeNull();
    expect(parseDmyToIso("31/04/2026")).toBeNull();
    expect(parseDmyToIso("2026-12-25")).toBeNull();
    expect(parseDmyToIso("abc")).toBeNull();
  });

  it("khóa các ngày quá khứ so với ngày cục bộ", () => {
    const localNow = new Date(2026, 11, 21, 8, 30, 0); // 21/12/2026 giờ cục bộ
    const today = getLocalTodayIso(localNow);
    expect(today).toBe("2026-12-21");

    expect(isPastDate("2026-12-20", today)).toBe(true);
    expect(isPastDate("2026-12-21", today)).toBe(false);
    expect(isPastDate("2026-12-22", today)).toBe(false);

    const pastFrom = validateDateRangeInput({
      fromText: "20/12/2026",
      toText: "25/12/2026",
      minDateIso: today,
    });
    expect(pastFrom.valid).toBe(false);
    if (!pastFrom.valid) {
      expect(pastFrom.error).toContain("quá khứ");
    }

    const pastTo = validateDateRangeInput({
      fromText: "21/12/2026",
      toText: "19/12/2026",
      minDateIso: today,
    });
    expect(pastTo.valid).toBe(false);
    if (!pastTo.valid) {
      expect(pastTo.error).toContain("quá khứ");
    }
  });

  it("chặn khi ngày trả nhỏ hơn ngày nhận hoặc sai định dạng, cho phép khi ngày trả >= ngày nhận", () => {
    const today = "2026-12-21";

    const reversed = validateDateRangeInput({
      fromText: "28/12/2026",
      toText: "25/12/2026",
      minDateIso: today,
    });
    expect(reversed.valid).toBe(false);
    if (!reversed.valid) {
      expect(reversed.error).toBe("Ngày trả phải sau hoặc bằng Ngày nhận.");
    }

    const invalidFormat = validateDateRangeInput({
      fromText: "31/02/2026",
      toText: "28/12/2026",
      minDateIso: today,
    });
    expect(invalidFormat.valid).toBe(false);
    if (!invalidFormat.valid) {
      expect(invalidFormat.error).toContain("dd/mm/yyyy");
    }

    const missingTo = validateDateRangeInput({
      fromText: "25/12/2026",
      toText: "",
      minDateIso: today,
      requireBoth: true,
    });
    expect(missingTo.valid).toBe(false);
    if (!missingTo.valid) {
      expect(missingTo.error).toContain("Ngày trả");
    }

    const sameDay = validateDateRangeInput({
      fromText: "25/12/2026",
      toText: "25/12/2026",
      minDateIso: today,
    });
    expect(sameDay).toEqual({
      valid: true,
      fromIso: "2026-12-25",
      toIso: "2026-12-25",
    });

    const normalRange = validateDateRangeInput({
      fromText: "25/12/2026",
      toText: "28/12/2026",
      minDateIso: today,
    });
    expect(normalRange).toEqual({
      valid: true,
      fromIso: "2026-12-25",
      toIso: "2026-12-28",
    });
  });

  it("tạo lưới lịch 42 ô bắt đầu từ Thứ 2 và chuyển tháng chính xác qua đầu/cuối năm", () => {
    const cells = buildCalendarMonth({ year: 2026, month: 12 });
    expect(cells).toHaveLength(42);
    // 01/12/2026 là Thứ 3 -> ô đầu tiên (Thứ 2) là 30/11/2026
    expect(cells[0]).toEqual({
      iso: "2026-11-30",
      day: 30,
      inCurrentMonth: false,
    });
    expect(cells[1]).toEqual({
      iso: "2026-12-01",
      day: 1,
      inCurrentMonth: true,
    });

    expect(shiftYearMonth({ year: 2026, month: 12 }, 1)).toEqual({
      year: 2027,
      month: 1,
    });
    expect(shiftYearMonth({ year: 2026, month: 1 }, -1)).toEqual({
      year: 2025,
      month: 12,
    });
    expect(formatMonthHeading({ year: 2026, month: 12 })).toBe("Tháng 12, 2026");
  });
});

describe("SaveSearchAlertCard & DateRangePicker SSR markup (E5-F3-T1 #426)", () => {
  it("hiển thị nhãn Ngày nhận / Ngày trả, định dạng dd/mm/yyyy, không còn input type=date hay chữ ngày cảnh báo", () => {
    const html = renderToStaticMarkup(
      createElement(SaveSearchAlertCard, {
        query: "Sony A7",
        categoryId: 1,
        categoryName: "Máy ảnh",
        fromDate: "2026-12-25",
        toDate: "2026-12-28",
        todayUtc: "2026-12-21",
      }),
    );

    expect(html).toContain("Ngày nhận");
    expect(html).toContain("Ngày trả");
    expect(html).toContain('value="25/12/2026"');
    expect(html).toContain('value="28/12/2026"');
    expect(html).toContain('placeholder="dd/mm/yyyy"');
    expect(html).not.toContain('type="date"');
    expect(html.toLowerCase()).not.toContain("ngày cảnh báo");
  });

  it("hiển thị lỗi inline ngay tại DateRangePicker với aria-invalid=true và role=alert", () => {
    const html = renderToStaticMarkup(
      createElement(DateRangePicker, {
        fromDate: "2026-12-28",
        toDate: "2026-12-25",
        minDate: "2026-12-21",
        error: "Ngày trả phải sau hoặc bằng Ngày nhận.",
        onChange: () => {},
      }),
    );

    expect(html).toContain('role="alert"');
    expect(html).toContain('aria-invalid="true"');
    expect(html).toContain("Ngày trả phải sau hoặc bằng Ngày nhận.");
  });
});
