/**
 * Generates a self-signed TLS certificate for local HTTPS development:
 *   npm run cert   ->  certs/key.pem + certs/cert.pem
 * In the cloud the hosting provider terminates TLS with a real certificate.
 */
const fs = require('fs');
const path = require('path');
const selfsigned = require('selfsigned');

const dir = path.join(__dirname, '..', 'certs');
fs.mkdirSync(dir, { recursive: true });

const pems = selfsigned.generate([{ name: 'commonName', value: 'localhost' }], {
  keySize: 2048,
  days: 365,
  algorithm: 'sha256',
  extensions: [
    { name: 'basicConstraints', cA: false },
    { name: 'keyUsage', digitalSignature: true, keyEncipherment: true },
    { name: 'extKeyUsage', serverAuth: true },
    {
      name: 'subjectAltName',
      altNames: [
        { type: 2, value: 'localhost' },
        { type: 7, ip: '127.0.0.1' },
      ],
    },
  ],
});

fs.writeFileSync(path.join(dir, 'key.pem'), pems.private, { mode: 0o600 });
fs.writeFileSync(path.join(dir, 'cert.pem'), pems.cert);
console.log(`✔ Development certificate written to ${dir}`);
