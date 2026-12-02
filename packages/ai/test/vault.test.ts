import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { decryptSecret, encryptSecret, maskApiKey } from "../src/vault.ts";

test("AES-256-GCM vault round-trips and enforces AAD context", () => {
  const masterKey = crypto.randomBytes(32).toString("base64");
  const aad = "user-1:conn-1:groq";
  const secret = "gsk_test_1234567890abcdef";

  const encrypted = encryptSecret(secret, masterKey, "v1", aad);
  assert.notEqual(encrypted.ciphertext, secret);

  const decrypted = decryptSecret(encrypted, masterKey, aad);
  assert.equal(decrypted, secret);

  assert.throws(() => {
    decryptSecret(encrypted, masterKey, "user-2:conn-1:groq");
  });
});

test("maskApiKey hides middle characters", () => {
  assert.equal(maskApiKey("gsk_test_1234567890abcd"), "gsk_••••abcd");
});
