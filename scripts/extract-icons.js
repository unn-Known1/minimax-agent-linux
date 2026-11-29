#!/usr/bin/env node
/**
 * extract-icons.js — unpack PNG app icons from a Windows .ico file into a
 * hicolor icon theme layout.
 *
 * The upstream Windows build ships its application icon as `icon.ico`, which
 * contains PNG-encoded entries for 16, 20, 24, 32, 40, 48, 64, 128 and 256 px.
 * Linux desktops (GTK/Cinnamon/GNOME) cannot render `.ico` files from an icon
 * theme, so the entries have to be unpacked into real PNGs.
 *
 * Node.js is used on purpose: the project already requires Node.js >= 18
 * (backend daemon) and npm/npx (build), so this needs no extra dependency.
 * Only Node built-ins are used — no npm packages.
 *
 * Usage:
 *   node scripts/extract-icons.js <icon.ico> <target-hicolor-dir>
 *
 * Example:
 *   node scripts/extract-icons.js resources/resources/icon.ico /usr/share/icons/hicolor
 *
 * Result:
 *   <target-hicolor-dir>/16x16/apps/minimax-agent.png
 *   <target-hicolor-dir>/24x24/apps/minimax-agent.png
 *   ...
 */

'use strict';

const fs = require('fs');
const path = require('path');

// Sizes that exist in the standard hicolor theme. ICO entries for other
// sizes (20x20, 40x40, ...) are skipped — desktops scale the nearest
// available size instead.
const HICOLOR_SIZES = [16, 22, 24, 32, 36, 48, 64, 72, 96, 128, 256, 512];
const ICON_NAME = 'minimax-agent.png';
const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function extract(icoPath, targetDir) {
  const data = fs.readFileSync(icoPath);

  if (data.length < 6) {
    throw new Error(`${icoPath} is too small to be an ICO file`);
  }

  const reserved = data.readUInt16LE(0);
  const type = data.readUInt16LE(2);
  const count = data.readUInt16LE(4);

  if (reserved !== 0 || type !== 1) {
    throw new Error(`${icoPath} is not a valid ICO file`);
  }

  console.log(`  Reading ${count} entries from ${icoPath}`);

  const written = [];

  for (let i = 0; i < count; i++) {
    const base = 6 + i * 16;
    if (base + 16 > data.length) break;

    // ICO directory entry:
    //   width(1) height(1) colorCount(1) reserved(1) planes(2)
    //   bitCount(2) bytesInRes(4) imageOffset(4)
    let width = data.readUInt8(base);
    let height = data.readUInt8(base + 1);
    const size = data.readUInt32LE(base + 8);
    const offset = data.readUInt32LE(base + 12);

    // A dimension of 0 means 256 in the ICO format.
    if (width === 0) width = 256;
    if (height === 0) height = 256;

    if (width !== height) continue;
    if (!HICOLOR_SIZES.includes(width)) continue;

    const payload = data.subarray(offset, offset + size);
    if (payload.length < 8 || !payload.subarray(0, 8).equals(PNG_MAGIC)) {
      // BMP-encoded entries would need a real decoder — skip them.
      continue;
    }

    const directory = path.join(targetDir, `${width}x${width}`, 'apps');
    fs.mkdirSync(directory, { recursive: true });
    const destination = path.join(directory, ICON_NAME);
    fs.writeFileSync(destination, payload);
    written.push([width, destination]);
  }

  if (written.length === 0) {
    throw new Error('no PNG entries found in the ICO file — cannot install icons.');
  }

  written.sort((a, b) => a[0] - b[0]);
  for (const [width, destination] of written) {
    console.log(`  ${width}x${width}: ${destination}`);
  }

  return written;
}

function main() {
  const [, , icoPath, targetDir] = process.argv;

  if (!icoPath || !targetDir) {
    console.error('Usage: node extract-icons.js <icon.ico> <target-hicolor-dir>');
    return 2;
  }

  try {
    extract(icoPath, targetDir);
  } catch (error) {
    console.error(`ERROR: ${error.message}`);
    return 1;
  }

  return 0;
}

process.exit(main());
