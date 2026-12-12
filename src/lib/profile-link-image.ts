import sharp from "sharp";

export async function sanitizedProfileImage(mediaUrl: string, backend: string) {
 const url = new URL(mediaUrl);
 if (url.origin !== new URL(backend).origin || !url.pathname.startsWith("/api/storage/")) throw new Error("Invalid media");
 const image = await fetch(url, { cache: "no-store", redirect: "error", referrerPolicy: "no-referrer", signal: AbortSignal.timeout(10000) });
 const type = image.headers.get("content-type")?.split(";")[0];
 if (!image.ok || !type || !["image/jpeg", "image/png", "image/webp", "image/gif", "image/avif"].includes(type)) throw new Error("Invalid image");
 return new Uint8Array(await sharp(Buffer.from(await image.arrayBuffer()), { limitInputPixels: 40_000_000 }).rotate().png().toBuffer());
}
