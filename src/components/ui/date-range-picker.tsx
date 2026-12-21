"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import {
  VI_WEEKDAY_LABELS,
  buildCalendarMonth,
  compareIsoDates,
  compareYearMonth,
  formatMonthHeading,
  getLocalTodayIso,
  isPastDate,
  isValidIsoDate,
  isoToDmy,
  isoToYearMonth,
  parseDmyToIso,
  shiftYearMonth,
  validateDateRangeInput,
  type YearMonth,
} from "@/lib/date-range";

export interface DateRangePickerProps {
  /** Giá trị ngày bắt đầu chuẩn ISO YYYY-MM-DD (hoặc chuỗi rỗng). */
  readonly fromDate: string;
  /** Giá trị ngày kết thúc chuẩn ISO YYYY-MM-DD (hoặc chuỗi rỗng). */
  readonly toDate: string;
  /** Callback cập nhật cặp giá trị chuẩn ISO YYYY-MM-DD cho form cha / API. */
  readonly onChange: (next: { fromDate: string; toDate: string }) => void;
  /** Ngày tối thiểu dự phòng cho SSR (YYYY-MM-DD); phía client sẽ tự đồng bộ ngày hôm nay cục bộ. */
  readonly minDate?: string;
  /** Nhãn ô bắt đầu (mặc định "Ngày nhận"). */
  readonly startLabel?: string;
  /** Nhãn ô kết thúc (mặc định "Ngày trả"). */
  readonly endLabel?: string;
  /** Thuộc tính name của ô bắt đầu. */
  readonly startName?: string;
  /** Thuộc tính name của ô kết thúc. */
  readonly endName?: string;
  /** Lỗi từ bên ngoài (ví dụ khi submit form cha). */
  readonly error?: string | null;
  /** Thông báo cho form cha biết lỗi inline hiện tại của picker. */
  readonly onValidationError?: (error: string | null) => void;
  /** Vô hiệu hóa toàn bộ picker. */
  readonly disabled?: boolean;
}

type ActiveEndpoint = "from" | "to";

function resolveInitialMonth(fromDate: string, minDateIso: string): YearMonth {
  return (
    isoToYearMonth(fromDate) ??
    isoToYearMonth(minDateIso) ?? { year: 2026, month: 1 }
  );
}

export function DateRangePicker({
  fromDate,
  toDate,
  onChange,
  minDate,
  startLabel = "Ngày nhận",
  endLabel = "Ngày trả",
  startName = "fromDate",
  endName = "toDate",
  error: externalError = null,
  onValidationError,
  disabled = false,
}: DateRangePickerProps) {
  const baseId = useId();
  const fromInputId = `${baseId}-from`;
  const toInputId = `${baseId}-to`;
  const errorId = `${baseId}-error`;
  const panelId = `${baseId}-calendar`;

  const containerRef = useRef<HTMLDivElement>(null);
  const lastEmittedRef = useRef({ fromDate, toDate });

  // Đồng bộ ngày hôm nay theo giờ cục bộ trên trình duyệt sau khi mount để tránh lệch hydration SSR.
  const [clientTodayIso, setClientTodayIso] = useState<string | null>(null);
  useEffect(() => {
    setClientTodayIso(getLocalTodayIso());
  }, []);

  const effectiveMinDate = useMemo(() => {
    if (clientTodayIso) return clientTodayIso;
    if (minDate && isValidIsoDate(minDate)) return minDate;
    return getLocalTodayIso();
  }, [clientTodayIso, minDate]);

  const [fromText, setFromText] = useState(() => isoToDmy(fromDate));
  const [toText, setToText] = useState(() => isoToDmy(toDate));
  const [internalError, setInternalError] = useState<string | null>(null);
  const [isOpen, setIsOpen] = useState(false);
  const [activeEndpoint, setActiveEndpoint] = useState<ActiveEndpoint>("from");
  const [hoveredIso, setHoveredIso] = useState<string | null>(null);
  const [viewMonth, setViewMonth] = useState<YearMonth>(() =>
    resolveInitialMonth(fromDate, minDate && isValidIsoDate(minDate) ? minDate : "2026-01-01"),
  );

  // Chỉ đồng bộ text khi props thay đổi từ bên ngoài (không ghi đè khi người dùng đang gõ).
  useEffect(() => {
    if (fromDate !== lastEmittedRef.current.fromDate) {
      lastEmittedRef.current.fromDate = fromDate;
      setFromText(isoToDmy(fromDate));
      setInternalError(null);
    }
  }, [fromDate]);

  useEffect(() => {
    if (toDate !== lastEmittedRef.current.toDate) {
      lastEmittedRef.current.toDate = toDate;
      setToText(isoToDmy(toDate));
      setInternalError(null);
    }
  }, [toDate]);

  useEffect(() => {
    const target = isoToYearMonth(fromDate) ?? isoToYearMonth(effectiveMinDate);
    if (target) setViewMonth(target);
  }, [fromDate, effectiveMinDate]);

  // Đóng panel lịch khi click ra ngoài hoặc nhấn Escape.
  useEffect(() => {
    if (!isOpen) return;

    function handlePointerDown(event: MouseEvent) {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setIsOpen(false);
      }
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setIsOpen(false);
      }
    }

    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen]);

  const minYearMonth = useMemo(
    () => isoToYearMonth(effectiveMinDate) ?? { year: 2026, month: 1 },
    [effectiveMinDate],
  );

  const canGoPrevMonth = compareYearMonth(viewMonth, minYearMonth) > 0;
  const cells = useMemo(() => buildCalendarMonth(viewMonth), [viewMonth]);

  const displayedError = externalError ?? internalError;

  function emitChange(nextFromDate: string, nextToDate: string) {
    lastEmittedRef.current = { fromDate: nextFromDate, toDate: nextToDate };
    onChange({ fromDate: nextFromDate, toDate: nextToDate });
  }

  function reportError(message: string | null) {
    setInternalError(message);
    onValidationError?.(message);
  }

  function applyTextsAndValidate(
    nextFromText: string,
    nextToText: string,
    requireBoth: boolean,
  ) {
    const result = validateDateRangeInput({
      fromText: nextFromText,
      toText: nextToText,
      minDateIso: effectiveMinDate,
      startLabel,
      endLabel,
      requireBoth,
    });

    if (!result.valid) {
      reportError(result.error);
      const parsedFrom = parseDmyToIso(nextFromText) ?? "";
      const parsedTo = parseDmyToIso(nextToText) ?? "";
      emitChange(parsedFrom, parsedTo);
      return result;
    }

    reportError(null);
    emitChange(result.fromIso, result.toIso);
    return result;
  }

  function handleFromInputChange(value: string) {
    setFromText(value);
    const trimmed = value.trim();
    if (!trimmed) {
      reportError(null);
      emitChange("", toDate);
      return;
    }
    // Validate ngay khi người dùng đã nhập đủ 10 ký tự dd/mm/yyyy
    if (trimmed.length >= 10) {
      const res = applyTextsAndValidate(trimmed, toText, false);
      if (res.valid && res.fromIso) {
        const ym = isoToYearMonth(res.fromIso);
        if (ym) setViewMonth(ym);
      }
    } else {
      reportError(null);
      emitChange("", toDate);
    }
  }

  function handleToInputChange(value: string) {
    setToText(value);
    const trimmed = value.trim();
    if (!trimmed) {
      reportError(null);
      emitChange(fromDate, "");
      return;
    }
    if (trimmed.length >= 10) {
      applyTextsAndValidate(fromText, trimmed, false);
    } else {
      reportError(null);
      emitChange(fromDate, "");
    }
  }

  function handleInputBlur() {
    if (!fromText.trim() && !toText.trim()) {
      reportError(null);
      return;
    }
    applyTextsAndValidate(fromText, toText, false);
  }

  function openFor(endpoint: ActiveEndpoint) {
    if (disabled) return;
    setActiveEndpoint(endpoint);
    const anchorIso =
      endpoint === "to" && isValidIsoDate(toDate)
        ? toDate
        : isValidIsoDate(fromDate)
          ? fromDate
          : effectiveMinDate;
    const ym = isoToYearMonth(anchorIso);
    if (ym) setViewMonth(ym);
    setIsOpen(true);
  }

  function handleSelectDay(dayIso: string) {
    if (disabled || isPastDate(dayIso, effectiveMinDate)) {
      return;
    }

    if (activeEndpoint === "from") {
      const nextFromText = isoToDmy(dayIso);
      setFromText(nextFromText);
      // Nếu chưa có ngày trả: chuyển sang chọn Ngày trả trên cùng lịch.
      if (!toText.trim()) {
        reportError(null);
        emitChange(dayIso, "");
        setActiveEndpoint("to");
        return;
      }

      const validation = applyTextsAndValidate(nextFromText, toText, false);
      if (validation.valid) {
        setActiveEndpoint("to");
      }
      return;
    }

    // activeEndpoint === "to"
    const nextToText = isoToDmy(dayIso);
    setToText(nextToText);

    if (!fromText.trim()) {
      // Nếu người dùng chọn Ngày trả trước khi có Ngày nhận
      reportError(null);
      emitChange("", dayIso);
      setActiveEndpoint("from");
      return;
    }

    const validation = applyTextsAndValidate(fromText, nextToText, false);
    if (validation.valid) {
      setIsOpen(false);
    }
  }

  function handleClear() {
    if (disabled) return;
    setFromText("");
    setToText("");
    setHoveredIso(null);
    setActiveEndpoint("from");
    reportError(null);
    emitChange("", "");
  }

  const parsedFromIso = parseDmyToIso(fromText) ?? "";
  const parsedToIso = parseDmyToIso(toText) ?? "";
  const hasValidRange =
    Boolean(parsedFromIso && parsedToIso) &&
    compareIsoDates(parsedToIso, parsedFromIso) >= 0;

  // Xem trước dải ngày khi rê chuột trong lúc đang chọn Ngày trả
  const previewEndIso =
    !parsedToIso &&
    activeEndpoint === "to" &&
    parsedFromIso &&
    hoveredIso &&
    !isPastDate(hoveredIso, effectiveMinDate) &&
    compareIsoDates(hoveredIso, parsedFromIso) >= 0
      ? hoveredIso
      : parsedToIso;

  const inputBaseClass = `h-11 w-full min-w-0 rounded-lg border bg-[var(--color-bg-surface)] pl-3 pr-9 text-sm tabular-nums text-[var(--color-text-main)] transition-colors placeholder:text-[var(--color-text-muted)] focus:outline-hidden focus:ring-2 focus:ring-offset-1 disabled:cursor-not-allowed disabled:bg-[var(--color-bg-base)] disabled:text-[var(--color-text-muted)] ${
    displayedError
      ? "border-[var(--color-status-error)] focus:ring-[var(--color-status-error)]"
      : "border-[var(--color-border-control)] focus:border-[var(--color-status-warning)] focus:ring-[var(--color-status-warning)]"
  }`;

  return (
    <div ref={containerRef} className="space-y-2">
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="flex flex-col gap-1.5">
          <label
            htmlFor={fromInputId}
            className="flex items-center gap-1 text-xs font-semibold text-[var(--color-text-main)] select-none"
          >
            <span>{startLabel}</span>
          </label>
          <div className="relative">
            <input
              id={fromInputId}
              name={startName}
              type="text"
              inputMode="numeric"
              autoComplete="off"
              placeholder="dd/mm/yyyy"
              disabled={disabled}
              value={fromText}
              aria-invalid={Boolean(displayedError)}
              aria-describedby={displayedError ? errorId : undefined}
              aria-expanded={isOpen}
              aria-controls={isOpen ? panelId : undefined}
              onFocus={() => openFor("from")}
              onClick={() => openFor("from")}
              onChange={(event) => handleFromInputChange(event.target.value)}
              onBlur={handleInputBlur}
              className={`${inputBaseClass} ${
                isOpen && activeEndpoint === "from" && !displayedError
                  ? "border-[var(--color-brand-primary)] ring-2 ring-[var(--color-brand-light)]"
                  : ""
              }`}
            />
            <button
              type="button"
              disabled={disabled}
              aria-label={`Mở lịch chọn ${startLabel}`}
              onClick={() => openFor("from")}
              className="absolute inset-y-0 right-0 flex w-9 items-center justify-center rounded-r-lg text-[var(--color-text-muted)] hover:text-[var(--color-text-main)] disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Icon name="calendar" size={16} />
            </button>
          </div>
        </div>

        <div className="flex flex-col gap-1.5">
          <label
            htmlFor={toInputId}
            className="flex items-center gap-1 text-xs font-semibold text-[var(--color-text-main)] select-none"
          >
            <span>{endLabel}</span>
          </label>
          <div className="relative">
            <input
              id={toInputId}
              name={endName}
              type="text"
              inputMode="numeric"
              autoComplete="off"
              placeholder="dd/mm/yyyy"
              disabled={disabled}
              value={toText}
              aria-invalid={Boolean(displayedError)}
              aria-describedby={displayedError ? errorId : undefined}
              aria-expanded={isOpen}
              aria-controls={isOpen ? panelId : undefined}
              onFocus={() => openFor("to")}
              onClick={() => openFor("to")}
              onChange={(event) => handleToInputChange(event.target.value)}
              onBlur={handleInputBlur}
              className={`${inputBaseClass} ${
                isOpen && activeEndpoint === "to" && !displayedError
                  ? "border-[var(--color-brand-primary)] ring-2 ring-[var(--color-brand-light)]"
                  : ""
              }`}
            />
            <button
              type="button"
              disabled={disabled}
              aria-label={`Mở lịch chọn ${endLabel}`}
              onClick={() => openFor("to")}
              className="absolute inset-y-0 right-0 flex w-9 items-center justify-center rounded-r-lg text-[var(--color-text-muted)] hover:text-[var(--color-text-main)] disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Icon name="calendar" size={16} />
            </button>
          </div>
        </div>
      </div>

      {displayedError && (
        <p
          id={errorId}
          role="alert"
          className="flex items-start gap-1.5 rounded-lg border border-[var(--color-status-error-border)] bg-[var(--color-status-error-surface)] px-3 py-2 text-xs font-medium text-[var(--color-status-error)]"
        >
          <Icon name="info" size={15} className="mt-0.5 shrink-0" />
          <span>{displayedError}</span>
        </p>
      )}

      {isOpen && (
        <div
          id={panelId}
          role="dialog"
          aria-label={`Lịch chọn ${startLabel} và ${endLabel}`}
          className="w-full rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)] p-3 shadow-sm sm:max-w-[360px]"
        >
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-[var(--color-border-subtle)] pb-2.5 text-xs">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setActiveEndpoint("from")}
                className={`rounded-md px-2 py-1 font-semibold transition-colors ${
                  activeEndpoint === "from"
                    ? "bg-[var(--color-brand-light)] text-[var(--color-navy)] ring-1 ring-[var(--color-brand-primary)]"
                    : "text-[var(--color-text-muted)] hover:bg-[var(--color-bg-base)]"
                }`}
              >
                {startLabel}: {fromText || "dd/mm/yyyy"}
              </button>
              <span className="text-[var(--color-text-muted)]" aria-hidden="true">
                →
              </span>
              <button
                type="button"
                onClick={() => setActiveEndpoint("to")}
                className={`rounded-md px-2 py-1 font-semibold transition-colors ${
                  activeEndpoint === "to"
                    ? "bg-[var(--color-brand-light)] text-[var(--color-navy)] ring-1 ring-[var(--color-brand-primary)]"
                    : "text-[var(--color-text-muted)] hover:bg-[var(--color-bg-base)]"
                }`}
              >
                {endLabel}: {toText || "dd/mm/yyyy"}
              </button>
            </div>
          </div>

          <div className="mb-2 flex items-center justify-between gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={!canGoPrevMonth}
              aria-label="Tháng trước"
              onClick={() => setViewMonth((prev) => shiftYearMonth(prev, -1))}
              className="min-h-9 min-w-9 px-2"
            >
              <Icon name="arrow" size={15} className="rotate-180" />
            </Button>
            <span className="text-sm font-semibold text-[var(--color-text-main)]">
              {formatMonthHeading(viewMonth)}
            </span>
            <Button
              type="button"
              variant="outline"
              size="sm"
              aria-label="Tháng sau"
              onClick={() => setViewMonth((prev) => shiftYearMonth(prev, 1))}
              className="min-h-9 min-w-9 px-2"
            >
              <Icon name="arrow" size={15} />
            </Button>
          </div>

          <div
            className="grid grid-cols-7 gap-1 text-center text-[11px] font-semibold text-[var(--color-text-muted)]"
            aria-hidden="true"
          >
            {VI_WEEKDAY_LABELS.map((dayLabel) => (
              <div key={dayLabel} className="py-1">
                {dayLabel}
              </div>
            ))}
          </div>

          <div
            className="mt-1 grid grid-cols-7 gap-1"
            onMouseLeave={() => setHoveredIso(null)}
          >
            {cells.map((cell) => {
              const past = isPastDate(cell.iso, effectiveMinDate);
              const isToday = cell.iso === effectiveMinDate;
              const isStart = Boolean(parsedFromIso && cell.iso === parsedFromIso);
              const isEnd = Boolean(parsedToIso && cell.iso === parsedToIso);
              const isInRange =
                Boolean(parsedFromIso && previewEndIso) &&
                compareIsoDates(cell.iso, parsedFromIso) > 0 &&
                compareIsoDates(cell.iso, previewEndIso) < 0 &&
                (hasValidRange || !parsedToIso);

              let cellStyle =
                "text-[var(--color-text-main)] hover:bg-[var(--color-bg-base)]";

              if (past) {
                cellStyle =
                  "text-[var(--color-text-muted)] opacity-35 cursor-not-allowed";
              } else if (isStart || isEnd) {
                cellStyle =
                  "bg-[var(--color-brand-primary)] text-[var(--color-navy)] font-bold hover:bg-[var(--color-brand-hover)]";
              } else if (isInRange) {
                cellStyle =
                  "bg-[var(--color-brand-light)] text-[var(--color-navy)] font-medium hover:bg-[var(--color-brand-soft)]/40";
              } else if (!cell.inCurrentMonth) {
                cellStyle =
                  "text-[var(--color-text-muted)]/70 hover:bg-[var(--color-bg-base)]";
              }

              return (
                <button
                  key={cell.iso}
                  type="button"
                  disabled={past}
                  aria-disabled={past}
                  aria-pressed={isStart || isEnd}
                  aria-label={isoToDmy(cell.iso)}
                  data-date={cell.iso}
                  onMouseEnter={() => {
                    if (!past) setHoveredIso(cell.iso);
                  }}
                  onClick={() => handleSelectDay(cell.iso)}
                  className={`flex h-10 w-full items-center justify-center rounded-lg text-xs tabular-nums transition-colors ${cellStyle} ${
                    isToday && !isStart && !isEnd
                      ? "ring-1 ring-[var(--color-navy)]"
                      : ""
                  }`}
                >
                  {cell.day}
                </button>
              );
            })}
          </div>

          <div className="mt-3 flex items-center justify-between gap-2 border-t border-[var(--color-border-subtle)] pt-2.5">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={handleClear}
              disabled={!fromText && !toText}
            >
              Xóa ngày
            </Button>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => setIsOpen(false)}
            >
              Đóng
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
