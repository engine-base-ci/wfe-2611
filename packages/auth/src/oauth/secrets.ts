// K-1514 鍵の字（印 ＋ 乱数 32 バイトの base64url＝43 字）と、DB に置く sha256 の 16 進（字そのものは置かない）
import { createHash, randomBytes } from "node:crypto";

export type SecretPrefix = "kma_" | "kmr_" | "kmc_" | "kac_";

export function newSecret(prefix: SecretPrefix): string {
  return `${prefix}${randomBytes(32).toString("base64url")}`;
}

export function sha256hex(s: string): string {
  return createHash("sha256").update(s, "utf8").digest("hex");
}
