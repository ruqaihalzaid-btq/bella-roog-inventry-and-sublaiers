import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Bella Roog Inventory",
  description: "Fabric stock, suppliers and team entries for Bella Roog BTQ.",
};

export const viewport: Viewport = { width: "device-width", initialScale: 1 };

// What the live website may load and contact: itself, its own database and Google Fonts. Anything else is blocked,
// so code slipped into the page can't come from, or send data to, another site. Only on the built, shared website.
const base = process.env.NODE_ENV === "production" ? process.env.NEXT_PUBLIC_SUPABASE_URL : undefined;
const db = base ? new URL(base).host : "";
const CSP = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval' blob:",
  "worker-src 'self' blob:",
  `connect-src 'self' blob: data: https://${db} wss://${db}`,
  `img-src 'self' data: blob: https://${db}`,
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' data: https://fonts.gstatic.com",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join("; ");

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        {db && <meta httpEquiv="Content-Security-Policy" content={CSP} />}
        <meta name="referrer" content="no-referrer" />
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Cormorant+Garamond:wght@500;600&family=Inter:wght@400;500;600&family=Tajawal:wght@400;500;700&display=swap"
        />
      </head>
      <body>{children}</body>
    </html>
  );
}
