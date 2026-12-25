// One hash of everything the published desktop image is built from. Line endings are normalised,
// so a Windows checkout and a Linux one agree.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const SOURCES = ['Dockerfile', 'desktop_driver.py', 'desktop-rules.json', 'openbox-rc.xml'];

export function desktopImageSourceHash(root) {
  const hash = createHash('sha256');
  for (const name of SOURCES) {
    const text = readFileSync(path.join(root, 'resources', 'desktop', name), 'utf8');
    hash.update(`${name}\0${text.replaceAll('\r\n', '\n')}\0`);
  }
  return hash.digest('hex');
}
