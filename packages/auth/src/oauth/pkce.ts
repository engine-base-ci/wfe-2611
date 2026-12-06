// K-1514 PKCE（RFC 7636・S256 だけ）
import { createHash } from "node:crypto";

/** code_verifier と code_challenge の形：43〜128 字の [A-Za-z0-9-._~] */
export const VERIFIER_RE = /^[A-Za-z0-9._~-]{43,128}$/;

/** sha256 の base64url（「=」なし） */
export function s256(verifier: string): string {
  return createHash("sha256").update(verifier, "ascii").digest("base64url");
}
