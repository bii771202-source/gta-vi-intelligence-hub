import type { NextConfig } from "next";

// GitHub Pages 的專案網站位於 /<repo> 之下，Actions 會自動帶入這個值。
const basePath = process.env.NEXT_PUBLIC_BASE_PATH ?? "";

const nextConfig: NextConfig = {
  output: "export",
  basePath,
  trailingSlash: true,
  images: { unoptimized: true },
};

export default nextConfig;
