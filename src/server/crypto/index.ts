import "server-only";
import { env } from "@/server/env";
import { decrypt, encrypt, parseKeyRing, type KeyRing } from "./encryption";

export { EncryptionError, envelopeKeyVersion } from "./encryption";
export { hmac, randomToken, safeEqual, sha256 } from "./hash";

let ring: KeyRing | undefined;

function keyRing(): KeyRing {
  ring ??= parseKeyRing(env().ENCRYPTION_KEYS);
  return ring;
}

/** Enkripsi data sensitif (payload pengiriman, secret TOTP) dengan kunci aktif. */
export function encryptSecret(plaintext: string, context: string) {
  return encrypt(plaintext, keyRing(), context);
}

export function decryptSecret(envelope: string, context: string) {
  return decrypt(envelope, keyRing(), context);
}
