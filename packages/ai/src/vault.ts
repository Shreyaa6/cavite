import crypto from "node:crypto";

export interface EncryptedSecret {
  keyId: string;
  iv: string;
  authTag: string;
  ciphertext: string;
}

/**
 * Encrypts a BYOK API key using AES-256-GCM with owner/connection/provider
 * bound as Additional Authenticated Data (AAD).
 */
export function encryptSecret(
  plaintext: string,
  masterKeyBase64: string,
  keyId: string,
  aadContext: string
): EncryptedSecret {
  const key = decodeKey(masterKeyBase64);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  cipher.setAAD(Buffer.from(aadContext, "utf8"));

  const encrypted = Buffer.concat([
    cipher.update(plaintext, "utf8"),
    cipher.final(),
  ]);
  const authTag = cipher.getAuthTag();

  return {
    keyId,
    iv: iv.toString("base64"),
    authTag: authTag.toString("base64"),
    ciphertext: encrypted.toString("base64"),
  };
}

/**
 * Decrypts a stored secret and verifies its AAD context.
 */
export function decryptSecret(
  secret: EncryptedSecret,
  masterKeyBase64: string,
  aadContext: string
): string {
  const key = decodeKey(masterKeyBase64);
  const decipher = crypto.createDecipheriv(
    "aes-256-gcm",
    key,
    Buffer.from(secret.iv, "base64")
  );
  decipher.setAAD(Buffer.from(aadContext, "utf8"));
  decipher.setAuthTag(Buffer.from(secret.authTag, "base64"));

  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(secret.ciphertext, "base64")),
    decipher.final(),
  ]);
  return decrypted.toString("utf8");
}

/**
 * Returns a safe display mask (never exposing the full secret).
 */
export function maskApiKey(apiKey: string): string {
  if (apiKey.length <= 8) return "••••••••";
  return `${apiKey.slice(0, 4)}••••${apiKey.slice(-4)}`;
}

function decodeKey(base64Key: string): Buffer {
  if (!base64Key) {
    throw new Error("Encryption key is missing (fail-closed).");
  }
  const buf = Buffer.from(base64Key, "base64");
  if (buf.length !== 32) {
    throw new Error("Encryption key must be exactly 32 bytes (base64).");
  }
  return buf;
}
