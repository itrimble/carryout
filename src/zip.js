// Minimal ZIP writer (stored, no compression) so nothing has to be loaded from the web.
const TABLE = Uint32Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c;
});
function crc32(bytes) {
  let c = 0xffffffff;
  for (const b of bytes) c = TABLE[(c ^ b) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

export function zip(files, now = new Date()) {
  const enc = new TextEncoder();
  const time = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1);
  const date = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
  const parts = [];
  const central = [];
  let offset = 0;
  let centralSize = 0;
  for (const { name, text, data: bytes } of files) {
    const n = enc.encode(name);
    const data = bytes || enc.encode(text);
    const crc = crc32(data);
    const local = new DataView(new ArrayBuffer(30));
    const dir = new DataView(new ArrayBuffer(46));
    local.setUint32(0, 0x04034b50, true);
    dir.setUint32(0, 0x02014b50, true);
    dir.setUint16(4, 20, true);
    // The same 26 bytes follow in both headers, two bytes later in the directory.
    for (const [v, o] of [[local, 4], [dir, 6]]) {
      v.setUint16(o, 20, true);
      v.setUint16(o + 2, 0x0800, true);
      v.setUint16(o + 6, time, true);
      v.setUint16(o + 8, date, true);
      v.setUint32(o + 10, crc, true);
      v.setUint32(o + 14, data.length, true);
      v.setUint32(o + 18, data.length, true);
      v.setUint16(o + 22, n.length, true);
    }
    dir.setUint32(42, offset, true);
    parts.push(local.buffer, n, data);
    central.push(dir.buffer, n);
    offset += 30 + n.length + data.length;
    centralSize += 46 + n.length;
  }
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, files.length, true);
  end.setUint16(10, files.length, true);
  end.setUint32(12, centralSize, true);
  end.setUint32(16, offset, true);
  return new Blob([...parts, ...central, end.buffer], { type: 'application/zip' });
}
