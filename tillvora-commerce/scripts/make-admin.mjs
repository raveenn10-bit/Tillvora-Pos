// Prints the SQL that adds an administrator, and the authenticator secret to scan or type.
//   SESSION_SECRET=... npm run admin:make -- owner@example.com "Owner name" owner
import { createCipheriv, createHash, randomBytes } from "node:crypto";
const [email, name, role] = process.argv.slice(2), secret = process.env.SESSION_SECRET;
if (!secret || !/^[^\s'@]+@[^\s'@]+$/.test(email ?? "") || !name || !["owner", "admin", "support", "finance", "release"].includes(role)) { console.error('Usage: SESSION_SECRET=... npm run admin:make -- email "Name" owner|admin|support|finance|release'); process.exit(1); }
const A = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567", totp = process.env.TOTP_SECRET ?? [...randomBytes(32)].map((b) => A[b & 31]).join("");
export function seal(session, text) { const iv = randomBytes(12), c = createCipheriv("aes-256-gcm", createHash("sha256").update(`totp:${session}`).digest(), iv); return `${iv.toString("base64")}.${Buffer.concat([c.update(text), c.final(), c.getAuthTag()]).toString("base64")}`; }
const id = `adm_${randomBytes(9).toString("hex")}`, q = (s) => `'${s.replace(/'/g, "''")}'`;
console.log(`INSERT INTO admin_users (id, email, name, totp_secret_enc, created_at) VALUES (${q(id)}, ${q(email.toLowerCase())}, ${q(name)}, ${q(seal(secret, totp))}, unixepoch());\nINSERT INTO role_assignments VALUES (${q(id)}, ${q(role)});`);
console.error(`\nAuthenticator secret (shown once): ${totp}\notpauth://totp/TILLVORA:${encodeURIComponent(email)}?secret=${totp}&issuer=TILLVORA`);
