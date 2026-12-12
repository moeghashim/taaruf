import { cookies } from "next/headers";
import crypto from "crypto";
import { cormorant, interTight, jetbrainsMono } from "@/app/fonts";
import AdminLogin from "@/components/admin-login";
import { AdminShell } from "@/components/admin/layout/admin-shell";

export default async function AdminShellLayout({ children }: { children: React.ReactNode }) {
  const cookieStore = await cookies();
  const adminToken = cookieStore.get("admin_token")?.value;

  const expectedToken = crypto
    .createHash("sha256")
    .update(process.env.ADMIN_PASSWORD + (process.env.ADMIN_TOKEN_SALT || "taaruf-admin-salt"))
    .digest("hex");

  const isAuthenticated = adminToken === expectedToken;

  if (!isAuthenticated) {
    return <AdminLogin />;
  }

  return (
    <div className={`${cormorant.variable} ${interTight.variable} ${jetbrainsMono.variable}`}>
      <AdminShell>{children}</AdminShell>
    </div>
  );
}
