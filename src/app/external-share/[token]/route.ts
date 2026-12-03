import crypto from "node:crypto";
import { ConvexHttpClient } from "convex/browser";
import { api } from "../../../../convex/_generated/api";
import { getAdminSecret } from "@/lib/admin-server";
export const dynamic = "force-dynamic";
const headers = { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "private, no-store, max-age=0", "X-Robots-Tag": "noindex, nofollow, noarchive", "Referrer-Policy": "no-referrer", "Content-Security-Policy": "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'", "X-Content-Type-Options": "nosniff" };
function escape(value: string) {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}
function document(content: string) {
  return '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow,noarchive"><meta name="referrer" content="no-referrer"><title>Shared profile | 1 Plus 1</title><style>body{margin:0;background:#faf9f6;color:#252b27;font:18px/1.6 Georgia,serif}main{max-width:640px;margin:64px auto;padding:0 24px}h1{font-size:36px;line-height:1.2;font-weight:500}p{max-width:65ch}figure{margin:24px 0}img{display:block;max-width:100%;height:auto}dl{margin:32px 0}dt{font:600 14px/1.5 system-ui;color:#465349}dd{white-space:pre-wrap;overflow-wrap:anywhere;margin:0 0 24px;font-size:22px}footer{border-top:1px solid #d9ded8;padding-top:24px;font:15px/1.6 system-ui}::selection{background:#d5e6d8}@media(max-width:480px){main{margin:32px auto}h1{font-size:30px}}</style></head><body><main>' + content + '</main></body></html>';
}
export async function GET(_request: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  let result = null;
  try {
    if (/^[a-f0-9]{64}$/.test(token) && !(process.env.VERCEL_ENV === "preview" && process.env.PREVIEW_BACKEND_ISOLATED !== "true")) {
      const client = new ConvexHttpClient(process.env.CONVEX_URL || process.env.NEXT_PUBLIC_CONVEX_URL!);
      result = await client.mutation(api.externalProfileShares.read, { adminSecret: getAdminSecret(), tokenHash: crypto.createHash("sha256").update(token).digest("hex") });
    }
  } catch { /* Fail closed without exposing backend details or bearer values. */ }
  // Convex may reuse a query result across requests; enforce expiry on this request's clock too.
  if (!result || !("profile" in result) || !result.profile || Date.now() >= result.expiresAt) return new Response(document('<h1>This profile is unavailable</h1><p>The link may have expired or been withdrawn. Ask the person who shared it for help.</p>'), { status: 404, headers });
  const photos = Array.from({length: result.photoCount ?? 0}, (_, index) => '<figure><img src="/external-share/' + token + '/media/' + index + '" alt="Profile photo ' + (index + 1) + '" referrerpolicy="no-referrer"></figure>').join("");
  const prayers = { sometimes: "Sometimes", strive_five: "Striving for five daily prayers", always_five: "Five daily prayers", five_and_sunnah: "Five daily prayers and Sunnah" };
  const sections = [["Name", result.profile.name], ["Bio", result.profile.bio], ["Career", result.profile.career], ["What I’m looking for", result.profile.lookingFor?.join("\n\n")]]
    .filter(([, value]) => value).map(([label, value]) => "<dt>" + label + "</dt><dd>" + escape(value!) + "</dd>").join("");
  return new Response(document('<h1>Shared profile</h1><p>A limited, read-only introduction.</p>' + photos + '<dl>' + sections + '<dt>Age</dt><dd>' + Number(result.profile.age) + '</dd><dt>Gender</dt><dd>' + (result.profile.gender === 'male' ? 'Man' : 'Woman') + '</dd>' + (result.profile.prayerCommitment ? '<dt>Prayer</dt><dd>' + prayers[result.profile.prayerCommitment] + '</dd>' : '') + '</dl><footer><p>Contact details are not included. This link expires ' + new Date(result.expiresAt).toISOString().replace('T', ' ').replace('.000Z', ' UTC') + '.</p><p>Please respect this person’s privacy and do not forward or copy their information. Information already viewed cannot be recalled.</p></footer>'), { headers });
}
