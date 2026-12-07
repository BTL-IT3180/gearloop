import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Ảnh tin đăng hỗ trợ URL ngoài bất kỳ do Owner nhập (US-002); tắt image optimizer để tránh lỗi host và SSRF proxy.
  images: {
    unoptimized: true,
  },
};

export default nextConfig;
