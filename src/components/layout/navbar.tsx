"use client";
import Link from "next/link";
import { useRef } from "react";
import { useSearchParams } from "next/navigation";
import type { CurrentUser } from "@/lib/auth";
import { logoutAction } from "@/features/auth/actions";
import { NotificationBell } from "@/features/notifications/NotificationBell";
import { ROLE_NAVIGATION } from "./nav-items";
import { Icon } from "../ui/icon";

const labels = {
  ADMIN: "Quản trị",
  OWNER: "Chủ thiết bị",
  RENTER: "Người thuê",
};

// Bản production: redirect từ server action về đúng trang đang mở không tải lại
// root layout, nên Navbar vẫn hiện người dùng cũ. Sau khi server thu hồi phiên và
// xóa cookie, tải lại toàn trang để mọi phần giao diện render lại không có phiên.
async function signOutAndReload(): Promise<void> {
  await logoutAction();
  window.location.assign("/");
}

export function Navbar({ user }: { readonly user: CurrentUser | null }) {
  const drawer = useRef<HTMLDialogElement>(null);
  const searchParams = useSearchParams();
  const links = user ? ROLE_NAVIGATION[user.role] : [];
  const close = () => drawer.current?.close();
  return (
    <header className="site-header" id="dau-trang">
      <a className="skip-link" href="#noi-dung">
        Chuyển đến nội dung
      </a>
      <div className="header-main page-width">
        <Link className="wordmark" href="/" aria-label="GearLoop, trang chủ">
          GearLoop
          <span className="brand-loop" aria-hidden="true" />
        </Link>
        <form
          className="header-search"
          method="get"
          action="/items"
          role="search"
          key={searchParams.toString()}
        >
          <label className="sr-only" htmlFor="header-query">
            Tìm thiết bị
          </label>
          <input
            id="header-query"
            name="q"
            type="search"
            maxLength={100}
            defaultValue={searchParams.get("q") ?? ""}
            placeholder="Tìm thiết bị bạn cần"
          />
          <button type="submit" aria-label="Tìm thiết bị">
            <Icon name="search" />
          </button>
        </form>
        <div className="header-account">
          {user ? (
            <div className="header-account-signed-in">
              <NotificationBell />
              <div className="header-account-meta">
                <Link
                  href={`/users/${user.id}`}
                  className="account-identity underline-offset-2 hover:underline"
                >
                  {user.name} · {labels[user.role]}
                </Link>
                <form action={signOutAndReload}>
                  <button className="logout-button" type="submit">
                    Đăng xuất <Icon name="logout" size={15} />
                  </button>
                </form>
              </div>
            </div>
          ) : (
            <Link href="/login" className="account-link">
              <span>Chào bạn,</span>
              <strong>
                Đăng nhập <Icon name="user" size={18} />
              </strong>
            </Link>
          )}
        </div>
        <button
          type="button"
          className="mobile-menu-button"
          aria-label="Mở menu"
          onClick={() => drawer.current?.showModal()}
        >
          <Icon name="menu" />
        </button>
      </div>
      <dialog
        ref={drawer}
        className="navigation-drawer"
        aria-labelledby="drawer-title"
        onClick={(e) => {
          if (e.target === e.currentTarget) close();
        }}
      >
        <div className="drawer-heading">
          <div>
            <span>GearLoop</span>
            <h2 id="drawer-title">
              {user ? labels[user.role] : "Khám phá cùng GearLoop"}
            </h2>
          </div>
          <button type="button" aria-label="Đóng menu" onClick={close}>
            <Icon name="close" />
          </button>
        </div>
        <nav aria-label="Điều hướng chính" className="drawer-content">
          <Link href="/" onClick={close}>
            Trang chủ
            <Icon name="arrow" size={16} />
          </Link>
          <Link href="/#danh-muc" onClick={close}>
            Danh mục thiết bị
            <Icon name="arrow" size={16} />
          </Link>
          <Link href="/#cach-hoat-dong" onClick={close}>
            Cách thuê & tiền cọc
            <Icon name="arrow" size={16} />
          </Link>
          {user && (
            <div className="drawer-section">
              <h3>Dành cho {labels[user.role].toLowerCase()}</h3>
              <Link href={`/users/${user.id}`} onClick={close}>
                Hồ sơ của tôi
                <Icon name="arrow" size={16} />
              </Link>
              <Link href="/notifications" onClick={close}>
                Thông báo
                <Icon name="arrow" size={16} />
              </Link>
              {links.map((item) =>
                item.enabled ? (
                  <Link key={item.href} href={item.href} onClick={close}>
                    {item.label}
                    <Icon name="arrow" size={16} />
                  </Link>
                ) : (
                  <span className="upcoming-link" key={item.href}>
                    {item.label}
                    <small>Coming soon</small>
                  </span>
                ),
              )}
            </div>
          )}
          {user ? (
            <form action={signOutAndReload} onSubmit={close}>
              <button className="drawer-signout" type="submit">
                Đăng xuất
                <Icon name="logout" size={18} />
              </button>
            </form>
          ) : (
            <Link className="drawer-login" href="/login" onClick={close}>
              Đăng nhập
              <Icon name="user" size={18} />
            </Link>
          )}
        </nav>
      </dialog>
    </header>
  );
}
