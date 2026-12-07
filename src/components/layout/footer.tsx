import Link from "next/link";

export function Footer() {
  return (
    <footer className="site-footer">
      <div className="page-width footer-grid">
        <div className="footer-brand">
          <Link className="wordmark" href="/">
            GearLoop
            <span className="brand-loop" aria-hidden="true" />
          </Link>
        </div>
        <nav className="footer-links" aria-label="Liên kết chân trang">
          <Link href="/items">Xem tin cho thuê</Link>
          <Link href="/#cach-hoat-dong">Cách thuê thiết bị</Link>
          <a
            href="https://github.com/BTL-IT3180/gearloop/issues/new?template=bug_report.yml&labels=bug"
            target="_blank"
            rel="noreferrer"
          >
            Báo lỗi cho nhóm
          </a>
        </nav>
      </div>
      <div className="page-width footer-bottom">
        <span>© 2026 GearLoop. Đồ án IT3180.</span>
        <span>Bản demo phục vụ học tập · Chưa có thanh toán thật</span>
      </div>
    </footer>
  );
}
