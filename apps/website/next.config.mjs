import path from "node:path";
import { fileURLToPath } from "node:url";
import createWithVercelToolbar from "@vercel/toolbar/plugins/next";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

/** @type {import("next").NextConfig} */

const withVercelToolbar = createWithVercelToolbar();
const nextConfig = withVercelToolbar({
	reactStrictMode: true,
	// Workspace packages ship TypeScript source, so Next compiles them like app code.
	transpilePackages: ["@ryan-bakes/recipe-scaling"],
	distDir: ".next",
	outputFileTracingRoot: path.join(__dirname, "../../"),
	experimental: {
		// Request Insights panel in Next DevTools and `next experimental-request-insights` CLI.
		// Only records under `next dev`; production builds ignore it.
		requestInsights: true,
	},
	images: {
		remotePatterns: [{ protocol: "https", hostname: "cdn.sanity.io" }],
	},
	async redirects() {
		return [
			{
				source: "/studio",
				destination: process.env.NEXT_PUBLIC_SANITY_STUDIO_URL,
				permanent: false,
			},
		];
	},
});

export default nextConfig;
