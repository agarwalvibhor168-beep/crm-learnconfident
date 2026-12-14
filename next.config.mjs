/** @type {import('next').NextConfig} */
const nextConfig = {
  experimental: { serverActions: { bodySizeLimit: "6mb" } },
  serverExternalPackages: ["exceljs"],
};
export default nextConfig;
