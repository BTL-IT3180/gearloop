"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import type { CurrentUser } from "@/lib/auth";
import { logoutAction } from "@/features/auth/actions";
import { NotificationBell } from "@/features/notifications/NotificationBell";
import { ROLE_NAVIGATION } from "./nav-items";
import { Badge } from "../ui/badge";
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

function getUserInitial(name: string | null | undefined): string {
  const trimmed = (name ?? "").trim();
  if (!trimmed) return "G";
  return trimmed.charAt(0).toUpperCase();
}

export function Navbar({ user }: { readonly user: CurrentUser | null }) {
  const drawer = useRef<HTMLDialogElement>(null);
  const accountMenuRef = useRef<HTMLDivElement>(null);
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const links = user ? ROLE_NAVIGATION[user.role] : [];
  const close = () => drawer.current?.close();

  useEffect(() => {
    setAccountMenuOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!accountMenuOpen) return;
    function handleOutsideClick(event: MouseEvent) {
      if (
        accountMenuRef.current &&
        !accountMenuRef.current.contains(event.target as Node)
      ) {
        setAccountMenuOpen(false);
      }
    }
    function handleEscape(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setAccountMenuOpen(false);
      }
    }
    document.addEventListener("mousedown", handleOutsideClick);
    document.addEventListener("keydown", handleEscape);
    return () => {
      document.removeEventListener("mousedown", handleOutsideClick);
      document.removeEventListener("keydown", handleEscape);
    };
  }, [accountMenuOpen]);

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
              <div className="account-menu" ref={accountMenuRef}>
                <button
                  type="button"
                  className="account-menu-trigger"
                  aria-label="Tài khoản"
                  aria-haspopup="menu"
                  aria-expanded={accountMenuOpen}
                  onClick={() => setAccountMenuOpen((prev) => !prev)}
                >
                  <span className="account-avatar" aria-hidden="true">
                    {getUserInitial(user.name)}
                  </span>
                  <span className="account-identity">
                    <span className="account-identity-name">{user.name}</span>
                    <Badge variant="default" size="sm" className="account-role-badge">
                      {labels[user.role]}
                    </Badge>
                  </span>
                  <span className="account-menu-chevron" aria-hidden="true">
                    ▾
                  </span>
                </button>
                {accountMenuOpen && (
                  <div
                    className="account-menu-panel"
                    role="menu"
                    aria-label="Tài khoản"
                  >
                    <Link
                      role="menuitem"
                      href={`/users/${user.id}`}
                      className="account-menu-item"
                      onClick={() => setAccountMenuOpen(false)}
                    >
                      Hồ sơ của tôi
                    </Link>
                    <form
                      action={signOutAndReload}
                      onSubmit={() => setAccountMenuOpen(false)}
                    >
                      <button
                        role="menuitem"
                        type="submit"
                        className="account-menu-signout"
                      >
                        Đăng xuất <Icon name="logout" size={15} />
                      </button>
                    </form>
                  </div>
                )}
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

      <nav aria-label="Điều hướng chính" className="header-desktop-nav">
        <div className="page-width desktop-nav-list">
          {user ? (
            <>
              {links.map((item) =>
                item.enabled ? (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={`desktop-nav-link${pathname === item.href ? " is-active" : ""}`}
                    aria-current={pathname === item.href ? "page" : undefined}
                  >
                    {item.label}
                  </Link>
                ) : (
                  <span className="desktop-nav-upcoming" key={item.href}>
                    {item.label}
                    <small>Coming soon</small>
                  </span>
                ),
              )}
              <Link
                href="/notifications"
                className={`desktop-nav-link${pathname === "/notifications" ? " is-active" : ""}`}
                aria-current={pathname === "/notifications" ? "page" : undefined}
              >
                Thông báo
              </Link>
            </>
          ) : (
            <>
              <Link
                href="/"
                className={`desktop-nav-link${pathname === "/" ? " is-active" : ""}`}
                aria-current={pathname === "/" ? "page" : undefined}
              >
                Trang chủ
              </Link>
              <Link href="/#danh-muc" className="desktop-nav-link">
                Danh mục thiết bị
              </Link>
              <Link href="/#cach-hoat-dong" className="desktop-nav-link">
                Cách thuê &amp; tiền cọc
              </Link>
              <Link
                href="/items"
                className={`desktop-nav-link${pathname === "/items" ? " is-active" : ""}`}
                aria-current={pathname === "/items" ? "page" : undefined}
              >
                Khám phá thiết bị
              </Link>
            </>
          )}
        </div>
      </nav>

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
