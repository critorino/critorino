import { crc32, deflateRawSync, gzipSync } from "node:zlib";

export interface Entry {
  path: string;
  data: Buffer;
  mode?: number;
}

const BLOCK = 512;
const padded = (data: Buffer, size: number): Buffer => (data.length % size ? Buffer.concat([data, Buffer.alloc(size - (data.length % size))]) : data);

function header(path: string, size: number, mode: number, folder: boolean, seconds: number): Buffer {
  if (Buffer.byteLength(path) > 100) throw new Error(`${path} is too long for a tar entry.`);
  const block = Buffer.alloc(BLOCK);
  const octal = (value: number, at: number, width: number) => block.write(`${value.toString(8).padStart(width - 1, "0")}\0`, at, "latin1");
  block.write(path, 0, "utf8");
  octal(mode, 100, 8);
  octal(0, 108, 8);
  octal(0, 116, 8);
  octal(size, 124, 12);
  octal(seconds, 136, 12);
  block.fill(" ", 148, 156);
  block.write(folder ? "5" : "0", 156, "latin1");
  block.write("ustar\x0000", 257, "latin1");
  block.write("root", 265, "latin1");
  block.write("root", 297, "latin1");
  const sum = block.reduce((total: number, byte: number) => total + byte, 0);
  block.write(`${sum.toString(8).padStart(6, "0")}\0 `, 148, "latin1");
  return block;
}

export function tarGz(entries: readonly Entry[], seconds: number): Buffer {
  const folders = new Set<string>();
  const parts: Buffer[] = [];
  for (const { path, data, mode = 0o644 } of entries) {
    const steps = path.replace(/^\.\//, "").split("/").slice(0, -1);
    const root = path.startsWith("./") ? "./" : "";
    steps.forEach((_, index) => {
      const folder = `${root}${steps.slice(0, index + 1).join("/")}/`;
      if (folders.has(folder)) return;
      folders.add(folder);
      parts.push(header(folder, 0, 0o755, true, seconds));
    });
    parts.push(header(path, data.length, mode, false, seconds), padded(data, BLOCK));
  }
  return gzipSync(Buffer.concat([...parts, Buffer.alloc(BLOCK * 2)]), { level: 9 });
}

export function ar(entries: readonly Entry[], seconds: number): Buffer {
  const parts: Buffer[] = [Buffer.from("!<arch>\n")];
  for (const { path, data } of entries) {
    parts.push(Buffer.from(`${path.padEnd(16)}${String(seconds).padEnd(12)}${"0".padEnd(6)}${"0".padEnd(6)}${"100644".padEnd(8)}${String(data.length).padEnd(10)}\`\n`), data);
    if (data.length % 2) parts.push(Buffer.from("\n"));
  }
  return Buffer.concat(parts);
}

/** Dates in a zip start in 1980 and count in steps of two seconds. */
export function zip(entries: readonly Entry[], seconds: number): Buffer {
  const at = new Date(Math.max(seconds, 315_619_200) * 1000);
  const time = (at.getUTCHours() << 11) | (at.getUTCMinutes() << 5) | (at.getUTCSeconds() >> 1);
  const day = ((at.getUTCFullYear() - 1980) << 9) | ((at.getUTCMonth() + 1) << 5) | at.getUTCDate();
  const files: Buffer[] = [];
  const index: Buffer[] = [];
  let offset = 0;
  for (const { path, data, mode = 0o644 } of [...entries].sort((a, b) => (a.path < b.path ? -1 : 1))) {
    const name = Buffer.from(path);
    const packed = deflateRawSync(data, { level: 9 });
    // From "version needed" to "extra field length", the same in both places a zip describes a file.
    const about = Buffer.alloc(26);
    [20, 0x0800, 8, time, day].forEach((value, position) => about.writeUInt16LE(value, position * 2));
    [crc32(data), packed.length, data.length].forEach((value, position) => about.writeUInt32LE(value, 10 + position * 4));
    about.writeUInt16LE(name.length, 22);
    files.push(Buffer.from("PK\x03\x04", "latin1"), about, name, packed);
    const more = Buffer.alloc(14);
    more.writeUInt32LE((0o100000 | mode) * 0x10000, 6);
    more.writeUInt32LE(offset, 10);
    index.push(Buffer.from("PK\x01\x02\x14\x03", "latin1"), about, more, name);
    offset += 30 + name.length + packed.length;
  }
  const list = Buffer.concat(index);
  const end = Buffer.alloc(22);
  end.write("PK\x05\x06", 0, "latin1");
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(list.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...files, list, end]);
}
