import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  images: {
    unoptimized: true,
  },
  serverExternalPackages: ["exceljs", "@prisma/client", "prisma", "unpdf"],
};

export default nextConfig;
