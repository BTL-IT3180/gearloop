import { redirect } from "next/navigation";
import { NotificationCenter } from "@/features/notifications/NotificationCenter";
import { NotificationTabs } from "@/features/notifications/NotificationTabs";
import { SavedSearchAlertsSection } from "@/features/notifications/SavedSearchAlertsSection";
import { getCurrentUser } from "@/lib/auth";
import { listNotificationPage } from "@/server/services/notification.service";
import { listMySavedSearchAlerts } from "@/server/services/saved-search-alert.service";

export const dynamic = "force-dynamic";

export default async function NotificationsPage({
  searchParams,
}: {
  searchParams?: Promise<{ page?: string; filter?: string; selected?: string }>;
}) {
  const user = await getCurrentUser();
  if (!user) {
    redirect("/login");
  }

  const params = (await searchParams) ?? {};
  const unreadOnly = params.filter === "unread";
  const rawSelected = params.selected;
  const selectedId =
    rawSelected && /^\d+$/.test(rawSelected) ? Number(rawSelected) : null;

  const [{ items, unreadCount, total, page, pageCount }, savedAlerts] =
    await Promise.all([
      listNotificationPage(user, Number(params.page), unreadOnly),
      user.role === "RENTER" ? listMySavedSearchAlerts(user) : null,
    ]);

  const inbox = (
    <NotificationCenter
      key={`${unreadOnly}:${params.page ?? "1"}:${selectedId}`}
      initialItems={items}
      initialUnreadCount={unreadCount}
      initialSelectedId={selectedId}
      userRole={user.role}
      total={total}
      page={page}
      pageCount={pageCount}
      unreadOnly={unreadOnly}
    />
  );

  return (
    <div className="page-width max-w-5xl space-y-6 py-8 sm:py-10">
      <header className="max-w-2xl">
        <h1 className="text-2xl font-bold tracking-tight text-[var(--color-navy)]">
          Trung tâm thông báo
        </h1>
        <p className="mt-2 text-sm leading-6 text-[var(--color-text-muted)]">
          Trạng thái đơn thuê, tiền cọc và khiếu nại của bạn.
        </p>
      </header>
      {savedAlerts ? (
        <NotificationTabs
          selectedId={selectedId}
          searches={<SavedSearchAlertsSection initialAlerts={savedAlerts} />}
        >
          {inbox}
        </NotificationTabs>
      ) : (
        inbox
      )}
    </div>
  );
}
