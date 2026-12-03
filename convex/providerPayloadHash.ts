import { hash } from "fast-sha256";
export const providerPayloadHash = (payload: unknown) => Array.from(hash(new TextEncoder().encode(JSON.stringify(payload))), b => b.toString(16).padStart(2,"0")).join("");
