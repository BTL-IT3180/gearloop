"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState, type FormEvent } from "react";
import { RoleBadge } from "@/components/layout/role-badge";
import {
  Badge,
  Button,
  Card,
  CardContent,
  EmptyState,
  Input,
} from "@/components/ui";
import { formatDayRange } from "@/features/items/format";
import type { ApiFailure, ApiSuccess } from "@/lib/api-response";
import { errorMessage } from "@/lib/error-catalog";
import { BOOKING_STATUS_LABELS } from "@/lib/notifications";
import {
  ADMIN_REASON_MAX_LENGTH,
  validateModerationReasonClient,
} from "@/lib/validation/admin-user";
import type { AdminUserView } from "@/server/services/admin-user.service";

type StatusFilter = "ALL" | "ACTIVE" | "LOCKED";

const auditDateTime = new Intl.DateTimeFormat("vi-VN", {
  dateStyle: "short",
  timeStyle: "short",
  timeZone: "Asia/Ho_Chi_Minh",
});

export function AdminUserManagement({
  initialUsers,
}: {
  readonly initialUsers: readonly AdminUserView[];
}) {
  const router = useRouter();
  const [users, setUsers] = useState<readonly AdminUserView[]>(initialUsers);
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("ALL");
  const [activeFormUserId, setActiveFormUserId] = useState<number | null>(null);
  const [reasonDrafts, setReasonDrafts] = useState<Record<number, string>>({});
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [submittingUserId, setSubmittingUserId] = useState<number | null>(null);

  const counts = useMemo(() => {
    const active = users.filter((u) => u.isActive).length;
    const locked = users.length - active;
    return { total: users.length, active, locked };
  }, [users]);

  const filteredUsers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return users.filter((user) => {
      if (statusFilter === "ACTIVE" && !user.isActive) return false;
      if (statusFilter === "LOCKED" && user.isActive) return false;
      if (!q) return true;
      return (
        user.fullName.toLowerCase().includes(q) ||
        user.email.toLowerCase().includes(q)
      );
    });
  }, [users, searchQuery, statusFilter]);

  function openModerationForm(userId: number) {
    setActiveFormUserId(userId);
    setFieldError(null);
    setFormError(null);
  }

  function closeModerationForm() {
    setActiveFormUserId(null);
    setFieldError(null);
    setFormError(null);
  }

  async function refreshUsersList() {
    try {
      const response = await fetch("/api/admin/users");
      if (!response.ok) return;
      const body = (await response.json()) as ApiSuccess<AdminUserView[]>;
      if (Array.isArray(body.data)) {
        setUsers(body.data);
      }
    } catch {
      // Bỏ qua lỗi làm mới phụ trợ
    }
  }

  async function handleModerationSubmit(
    event: FormEvent<HTMLFormElement>,
    user: AdminUserView,
  ) {
    event.preventDefault();
    const rawReason = reasonDrafts[user.id] ?? "";
    const validationError = validateModerationReasonClient(rawReason);
    if (validationError) {
      setFieldError(validationError);
      setFormError(null);
      return;
    }

    const action = user.isActive ? "lock" : "unlock";
    setFieldError(null);
    setFormError(null);
    setStatusMessage(null);
    setSubmittingUserId(user.id);

    try {
      const response = await fetch(`/api/admin/users/${user.id}/${action}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason: rawReason.trim() }),
      });

      const payload = (await response.json()) as
        | ApiSuccess<AdminUserView>
        | ApiFailure;

      if (!response.ok || !("data" in payload)) {
        const message =
          "error" in payload ? payload.error : errorMessage("ERR-SYS-001");
        setFormError(message);
        if (
          "code" in payload &&
          (payload.code === "ERR-USR-024" || payload.code === "ERR-SYS-002")
        ) {
          await refreshUsersList();
        }
        return;
      }

      const updatedUser = payload.data;
      setUsers((prev) =>
        prev.map((item) => (item.id === updatedUser.id ? updatedUser : item)),
      );
      setReasonDrafts((prev) => ({ ...prev, [user.id]: "" }));
      setActiveFormUserId(null);
      setStatusMessage(
        action === "lock"
          ? `Đã khóa tài khoản ${updatedUser.fullName} (${updatedUser.email}) và phát thông báo NTF-012.`
          : `Đã mở khóa tài khoản ${updatedUser.fullName} (${updatedUser.email}).`,
      );
      router.refresh();
    } catch {
      setFormError(errorMessage("ERR-SYS-001"));
    } finally {
      setSubmittingUserId(null);
    }
  }

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Card>
          <CardContent className="pt-5">
            <p className="text-xs font-medium text-[var(--color-text-muted)]">
              Tổng tài khoản
            </p>
            <p className="mt-1 text-2xl font-bold text-[var(--color-text-main)]">
              {counts.total}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-5">
            <p className="text-xs font-medium text-[var(--color-text-muted)]">
              Đang hoạt động
            </p>
            <p className="mt-1 text-2xl font-bold text-emerald-700">
              {counts.active}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-5">
            <p className="text-xs font-medium text-[var(--color-text-muted)]">
              Đã khóa
            </p>
            <p className="mt-1 text-2xl font-bold text-red-700">
              {counts.locked}
            </p>
          </CardContent>
        </Card>
      </div>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="w-full sm:max-w-sm">
          <Input
            id="admin-user-search"
            label="Tìm người dùng"
            type="search"
            value={searchQuery}
            onChange={(event) => setSearchQuery(event.target.value)}
            placeholder="Nhập tên hoặc email..."
          />
        </div>
        <div
          className="flex flex-wrap gap-2"
          role="group"
          aria-label="Lọc trạng thái tài khoản"
        >
          {(
            [
              { key: "ALL", label: "Tất cả" },
              { key: "ACTIVE", label: "Đang hoạt động" },
              { key: "LOCKED", label: "Đã khóa" },
            ] as const
          ).map((option) => (
            <Button
              key={option.key}
              variant={statusFilter === option.key ? "primary" : "outline"}
              size="sm"
              onClick={() => setStatusFilter(option.key)}
            >
              {option.label}
            </Button>
          ))}
        </div>
      </div>

      {statusMessage && (
        <div
          role="status"
          className="rounded-lg border border-emerald-300 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800"
        >
          {statusMessage}
        </div>
      )}

      {filteredUsers.length === 0 ? (
        <EmptyState
          title="Không tìm thấy người dùng phù hợp"
          description="Thử thay đổi từ khóa tìm kiếm hoặc bộ lọc trạng thái tài khoản."
        />
      ) : (
        <ul className="space-y-4">
          {filteredUsers.map((user) => {
            const isFormOpen = activeFormUserId === user.id;
            const isSubmitting = submittingUserId === user.id;
            const draftReason = reasonDrafts[user.id] ?? "";
            const isAdminAccount = user.role === "ADMIN";
            const reasonInputId = `moderation-reason-${user.id}`;

            return (
              <li key={user.id}>
                <Card data-testid={`user-card-${user.id}`}>
                  <CardContent className="space-y-4 pt-5">
                    <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
                      <div className="min-w-0 space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <h2 className="text-base font-semibold text-[var(--color-text-main)]">
                            {user.fullName}
                          </h2>
                          <RoleBadge role={user.role} />
                          <Badge variant={user.isActive ? "success" : "danger"}>
                            {user.isActive ? "Đang hoạt động" : "Đã khóa"}
                          </Badge>
                        </div>
                        <p className="break-all text-sm text-[var(--color-text-muted)]">
                          {user.email} · ID #{user.id}
                        </p>
                      </div>

                      <div className="flex shrink-0 flex-wrap items-center gap-2">
                        {isAdminAccount ? (
                          <span className="text-xs font-medium text-[var(--color-text-muted)]">
                            Tài khoản quản trị
                          </span>
                        ) : !isFormOpen ? (
                          <Button
                            variant={user.isActive ? "danger" : "primary"}
                            size="sm"
                            onClick={() => openModerationForm(user.id)}
                          >
                            {user.isActive
                              ? "Khóa tài khoản"
                              : "Mở khóa tài khoản"}
                          </Button>
                        ) : null}
                      </div>
                    </div>

                    {user.activeBookings.length > 0 && (
                      <div className="space-y-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-950">
                        <p className="font-semibold">
                          Đang có {user.activeBookings.length} lượt thuê đang diễn ra (cần xử lý trước khi khóa):
                        </p>
                        <ul className="space-y-1 text-xs">
                          {user.activeBookings.map((booking) => (
                            <li key={booking.id} className="break-words">
                              • Đơn #{booking.id} · {booking.itemTitle} (
                              {formatDayRange(
                                booking.startDate,
                                booking.endDate,
                              )}
                              ) · {BOOKING_STATUS_LABELS[booking.status]} · Vai
                              trò:{" "}
                              {booking.userRoleInBooking === "OWNER"
                                ? "Chủ thiết bị"
                                : "Người thuê"}
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {user.lastModeration && (
                      <div className="rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-bg-base)] p-3 text-xs text-[var(--color-text-muted)]">
                        <span className="font-semibold text-[var(--color-text-main)]">
                          Kiểm toán gần nhất:
                        </span>{" "}
                        {user.lastModeration.action === "user.lock"
                          ? "Khóa tài khoản"
                          : "Mở khóa tài khoản"}{" "}
                        vào{" "}
                        {auditDateTime.format(
                          new Date(user.lastModeration.createdAt),
                        )}
                        {user.lastModeration.actorName
                          ? ` bởi ${user.lastModeration.actorName}`
                          : ""}
                        {user.lastModeration.reason
                          ? ` — Lý do: ${user.lastModeration.reason}`
                          : ""}
                      </div>
                    )}

                    {isFormOpen && !isAdminAccount && (
                      <form
                        onSubmit={(event) => handleModerationSubmit(event, user)}
                        noValidate
                        className="space-y-3 rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-bg-base)] p-4"
                      >
                        <div className="space-y-1.5">
                          <label
                            htmlFor={reasonInputId}
                            className="block text-sm font-medium text-[var(--color-text-main)]"
                          >
                            {user.isActive
                              ? "Lý do khóa tài khoản *"
                              : "Lý do mở khóa tài khoản *"}
                          </label>
                          <textarea
                            id={reasonInputId}
                            name="reason"
                            rows={3}
                            maxLength={ADMIN_REASON_MAX_LENGTH}
                            value={draftReason}
                            onChange={(event) => {
                              const value = event.target.value;
                              setReasonDrafts((prev) => ({
                                ...prev,
                                [user.id]: value,
                              }));
                              if (fieldError) setFieldError(null);
                              if (formError) setFormError(null);
                            }}
                            aria-invalid={
                              fieldError || formError ? "true" : undefined
                            }
                            placeholder="Nhập rõ lý do xử lý (tối thiểu 10 ký tự)..."
                            className={`w-full rounded-lg border bg-[var(--color-bg-surface)] px-3 py-2 text-sm text-[var(--color-text-main)] placeholder:text-[var(--color-text-muted)] focus:outline-hidden focus:ring-2 ${
                              fieldError || formError
                                ? "border-[var(--color-status-error)] focus:ring-[var(--color-focus-danger)]"
                                : "border-[var(--color-border-control)] focus:ring-[var(--color-status-warning)]"
                            }`}
                          />
                          <p className="text-xs text-[var(--color-text-muted)]">
                            Tối thiểu 10 ký tự · Sẽ ghi bất biến vào AuditLog.
                          </p>
                          {fieldError && (
                            <p className="text-xs font-medium text-red-700">
                              {fieldError}
                            </p>
                          )}
                        </div>

                        {formError && (
                          <div
                            role="alert"
                            className="rounded-lg border border-[var(--color-status-error)] bg-red-50 px-3 py-2 text-sm text-red-700"
                          >
                            {formError}
                          </div>
                        )}

                        <div className="flex flex-wrap items-center gap-2">
                          <Button
                            type="submit"
                            variant={user.isActive ? "danger" : "primary"}
                            size="sm"
                            isLoading={isSubmitting}
                          >
                            {user.isActive
                              ? "Xác nhận khóa tài khoản"
                              : "Xác nhận mở khóa"}
                          </Button>
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={isSubmitting}
                            onClick={closeModerationForm}
                          >
                            Hủy
                          </Button>
                        </div>
                      </form>
                    )}
                  </CardContent>
                </Card>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
