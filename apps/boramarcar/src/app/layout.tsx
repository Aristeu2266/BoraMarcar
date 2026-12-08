import type { Metadata, Viewport } from "next";
import { cookies } from "next/headers";
import { THEME_COLOR, THEME_COOKIE, parseTheme } from "@/lib/theme";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "BoraMarcar", template: "%s · BoraMarcar" },
  description: "Combinar rolê sem enquete perdida no grupo.",
  robots: { index: false, follow: false, nocache: true },
};

async function currentTheme() {
  return parseTheme((await cookies()).get(THEME_COOKIE)?.value);
}

export async function generateViewport(): Promise<Viewport> {
  const theme = await currentTheme();
  return {
    width: "device-width",
    initialScale: 1,
    themeColor:
      theme === "system"
        ? [
            { media: "(prefers-color-scheme: light)", color: THEME_COLOR.light },
            { media: "(prefers-color-scheme: dark)", color: THEME_COLOR.dark },
          ]
        : THEME_COLOR[theme],
  };
}

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const theme = await currentTheme();
  return (
    <html lang="pt-BR" className="h-full antialiased" data-theme={theme}>
      <body className="min-h-full">{children}</body>
    </html>
  );
}
