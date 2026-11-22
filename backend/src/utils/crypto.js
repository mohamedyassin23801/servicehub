/**
 * Cryptography helpers.
 *
 *  - encrypt/decrypt: AES-256-GCM for personal data stored at rest (phone numbers).
 *    GCM is authenticated encryption, so tampered ciphertext fails to decrypt.
 *  - randomToken: cryptographically secure session tokens.
 *  - sha256: one-way hash used to store session ids in the database.
 */
const crypto = require('crypto');

const ALGORITHM = 'aes-256-gcm';
const IV_BYTES = 12;

function createCipherSuite(hexKey) {
  if (!/^[0-9a-fA-F]{64}$/.test(hexKey || '')) {
    throw new Error('DATA_ENCRYPTION_KEY must be 64 hex characters (32 bytes)');
  }
  const key = Buffer.from(hexKey, 'hex');

  return {
    /** Returns "iv.tag.ciphertext" (base64url parts) or null for empty input. */
    encrypt(plainText) {
      if (plainText === null || plainText === undefined || plainText === '') return null;
      const iv = crypto.randomBytes(IV_BYTES);
      const cipher = crypto.createCipheriv(ALGORITHM, key, iv);
      const encrypted = Buffer.concat([cipher.update(String(plainText), 'utf8'), cipher.final()]);
      const tag = cipher.getAuthTag();
      return [iv, tag, encrypted].map((b) => b.toString('base64url')).join('.');
    },

    decrypt(payload) {
      if (!payload) return null;
      const [iv, tag, data] = payload.split('.').map((p) => Buffer.from(p, 'base64url'));
      const decipher = crypto.createDecipheriv(ALGORITHM, key, iv);
      decipher.setAuthTag(tag);
      return Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8');
    },
  };
}

function randomToken(bytes = 32) {
  return crypto.randomBytes(bytes).toString('hex');
}

function sha256(value) {
  return crypto.createHash('sha256').update(String(value)).digest('hex');
}

module.exports = { createCipherSuite, randomToken, sha256 };
