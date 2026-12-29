import { createHash } from 'node:crypto';
import fs from 'node:fs';

/** Download `url` to `dest` unless it's already there, refusing bytes that don't match the pinned hash. */
export async function downloadPinned(url: string, sha256: string, dest: string): Promise<void> {
  if (fs.existsSync(dest)) return;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Download failed: ${url} ${res.status}`);
  const bytes = Buffer.from(await res.arrayBuffer());
  const got = createHash('sha256').update(bytes).digest('hex');
  if (got !== sha256) throw new Error(`Download rejected: ${url} has hash ${got}`);
  const tmp = `${dest}.${process.pid}.part`;
  fs.writeFileSync(tmp, bytes);
  fs.renameSync(tmp, dest);
}
