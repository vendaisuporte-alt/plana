import "./globals.css";
import { BRAND } from "@/lib/brand";
export const metadata = { title: BRAND };
export default function Root({ children }: { children: React.ReactNode }) {
  return <html lang="pt-BR"><head>
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <link rel="preconnect" href="https://fonts.googleapis.com" /><link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
    <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600&family=JetBrains+Mono:wght@400;500&display=swap" />
  </head><body>{children}</body></html>;
}
