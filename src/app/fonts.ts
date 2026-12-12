import localFont from "next/font/local";

export const cormorant = localFont({
  src: [
    { path: "./fonts/cormorant-garamond-500-normal.woff", weight: "500", style: "normal" },
    { path: "./fonts/cormorant-garamond-500-italic.woff", weight: "500", style: "italic" },
  ],
  variable: "--font-admin-serif",
  adjustFontFallback: "Times New Roman",
  display: "swap",
});

export const interTight = localFont({
  src: [
    { path: "./fonts/inter-tight-400-normal.woff", weight: "400", style: "normal" },
    { path: "./fonts/inter-tight-500-normal.woff", weight: "500", style: "normal" },
    { path: "./fonts/inter-tight-600-normal.woff", weight: "600", style: "normal" },
  ],
  variable: "--font-admin-sans",
  display: "swap",
});

export const jetbrainsMono = localFont({
  src: [
    { path: "./fonts/jetbrains-mono-400-normal.woff", weight: "400", style: "normal" },
    { path: "./fonts/jetbrains-mono-500-normal.woff", weight: "500", style: "normal" },
  ],
  variable: "--font-admin-mono",
  display: "swap",
});

