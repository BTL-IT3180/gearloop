import { redirect } from "next/navigation";
import { NotificationCenter } from "@/features/notifications/NotificationCenter";
import { getCurrentUser } from "@/lib/auth";
import { listUserNotifications } from "@/server/services/notification.service";

export const dynamic = "force-dynamic";

export default async function NotificationsPage({
  searchParams,
}: {
  searchParams?: Promise<{ selected?: string }>;
}) {
  const user = await getCurrentUser();
  if (!user) {
    redirect("/login");
  }

  const params = await searchParams;
  const rawSelected = params?.selected;
  const parsedSelected =
    rawSelected && /^\d+$/.test(rawSelected) ? Number(rawSelected) : null;

  const { items, unreadCount } = await listUserNotifications(user, {
    limit: 50,
  });

  return (
    <div className="page-width max-w-5xl py-8 sm:py-10">
      <NotificationCenter
        initialItems={items}
        initialUnreadCount={unreadCount}
        initialSelectedId={parsedSelected}
        userRole={user.role}
      />
    </div>
  );
}
