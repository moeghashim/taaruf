import type { Metadata } from "next";
import { cormorant, interTight, jetbrainsMono } from "./fonts";
import "./globals.css";
import { ConvexProvider } from "@/components/convex-provider";

export const metadata: Metadata = {
  title: "1 Plus 1 | Taaruf Registration",
  description:
    "Find your perfect match with 1 Plus 1 Matching & Taaruf. A premium matchmaking service dedicated to helping you discover meaningful connections.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className={`${cormorant.variable} ${interTight.variable} ${jetbrainsMono.variable} antialiased`}>
        {process.env.VERCEL_ENV === "preview" && process.env.PREVIEW_BACKEND_ISOLATED !== "true" && (
          <div role="status" style={{ background: "#fff3cd", color: "#664d03", padding: 12, textAlign: "center" }}>
            UI-review-only preview — backend access disabled. No real submissions. An isolated backend is required for functional testing.
          </div>
        )}
        <ConvexProvider reviewOnly={process.env.VERCEL_ENV === "preview" && process.env.PREVIEW_BACKEND_ISOLATED !== "true"}>{children}</ConvexProvider>
      </body>
    </html>
  );
}
