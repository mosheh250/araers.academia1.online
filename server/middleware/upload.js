import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import multer from 'multer';
import { config } from '../config/env.js';
import { badRequest } from '../utils/http.js';

export const INCIDENT_UPLOAD_DIR = path.join(config.uploads.dir, 'incidents');
fs.mkdirSync(INCIDENT_UPLOAD_DIR, { recursive: true });

const ALLOWED = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp' };

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, INCIDENT_UPLOAD_DIR),
  // Random server-side names: user-supplied filenames are never used on disk.
  filename: (_req, file, cb) => cb(null, `${crypto.randomUUID()}${ALLOWED[file.mimetype]}`),
});

export const incidentUpload = multer({
  storage,
  limits: { fileSize: config.uploads.maxMb * 1024 * 1024, files: 3, fields: 5 },
  fileFilter: (_req, file, cb) => {
    if (!ALLOWED[file.mimetype]) return cb(badRequest('Only JPEG, PNG or WebP photos are accepted.'));
    cb(null, true);
  },
});

const SIGNATURES = [
  { mime: 'image/jpeg', bytes: [0xff, 0xd8, 0xff] },
  { mime: 'image/png', bytes: [0x89, 0x50, 0x4e, 0x47] },
  { mime: 'image/webp', bytes: [0x52, 0x49, 0x46, 0x46] },
];

/** Verify file magic bytes match the declared type; delete files that don't. */
export async function verifyUploadedImages(files = []) {
  const valid = [];
  for (const f of files) {
    const fh = await fs.promises.open(f.path, 'r');
    const buf = Buffer.alloc(12);
    await fh.read(buf, 0, 12, 0);
    await fh.close();
    const sig = SIGNATURES.find((s) => s.mime === f.mimetype);
    const ok = sig && sig.bytes.every((b, i) => buf[i] === b) && (f.mimetype !== 'image/webp' || buf.toString('ascii', 8, 12) === 'WEBP');
    if (ok) valid.push(f);
    else await fs.promises.unlink(f.path).catch(() => {});
  }
  return valid;
}

export async function removeFiles(files = []) {
  await Promise.all(files.map((f) => fs.promises.unlink(f.path).catch(() => {})));
}
