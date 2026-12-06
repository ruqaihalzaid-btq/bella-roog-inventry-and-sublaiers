/** Static export so the app can be published as a claude.ai artifact. */
const nextConfig = {
  output: "export",
  assetPrefix: ".",
  images: { unoptimized: true },
};
export default nextConfig;
