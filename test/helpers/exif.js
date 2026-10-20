/**
 * Writes EXIF blocks for test images: camera make and model, a capture time and a GPS
 * position. The fixture script uses it to make a JPEG that carries location metadata, and
 * the metadata tests use it to check the reader.
 */

const TYPE_SIZE = { 1: 1, 2: 1, 4: 4, 5: 8 };

// Lays out one IFD at `offset`, with values that do not fit in four bytes placed after it.
// Returns the bytes and lets `pointers` patch LONG entries that point at later IFDs.
function writeIfd(entries, offset) {
  const sorted = [...entries].sort((a, b) => a.tag - b.tag);
  const headerSize = 2 + sorted.length * 12 + 4;
  const payloads = [];
  let dataOffset = offset + headerSize;
  const table = new DataView(new ArrayBuffer(headerSize));
  table.setUint16(0, sorted.length, true);
  sorted.forEach((entry, k) => {
    const bytes = encodeValue(entry);
    const at = 2 + k * 12;
    table.setUint16(at, entry.tag, true);
    table.setUint16(at + 2, entry.type, true);
    table.setUint32(at + 4, entry.type === 2 ? bytes.length : bytes.length / TYPE_SIZE[entry.type], true);
    if (bytes.length <= 4) {
      for (let i = 0; i < bytes.length; i += 1) table.setUint8(at + 8 + i, bytes[i]);
    } else {
      table.setUint32(at + 8, dataOffset, true);
      payloads.push(bytes);
      dataOffset += bytes.length + (bytes.length % 2);
      if (bytes.length % 2) payloads.push(new Uint8Array(1));
    }
  });
  return concat([new Uint8Array(table.buffer), ...payloads]);
}

function encodeValue({ type, value }) {
  if (type === 2) return new TextEncoder().encode(`${value}\0`);
  if (type === 1) return Uint8Array.from(value);
  if (type === 4) {
    const v = new DataView(new ArrayBuffer(4));
    v.setUint32(0, value, true);
    return new Uint8Array(v.buffer);
  }
  if (type === 5) {
    const v = new DataView(new ArrayBuffer(value.length * 8));
    value.forEach(([num, den], i) => {
      v.setUint32(i * 8, num, true);
      v.setUint32(i * 8 + 4, den, true);
    });
    return new Uint8Array(v.buffer);
  }
  throw new Error(`unsupported EXIF type ${type}`);
}

function concat(parts) {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}

function degrees(value) {
  const abs = Math.abs(value);
  const d = Math.floor(abs);
  const m = Math.floor((abs - d) * 60);
  const s = Math.round(((abs - d) * 60 - m) * 60 * 100);
  return [
    [d, 1],
    [m, 1],
    [s, 100],
  ];
}

/** A little-endian TIFF structure with camera, time and GPS tags. */
export function buildTiff({
  make = 'ExampleCam',
  model = 'Model 0',
  dateTime = '2026:01:01 09:30:00',
  lat,
  lon,
}) {
  const header = Uint8Array.from([0x49, 0x49, 0x2a, 0x00, 8, 0, 0, 0]);
  const gpsEntries = [
    { tag: 0, type: 1, value: [2, 3, 0, 0] },
    { tag: 1, type: 2, value: lat < 0 ? 'S' : 'N' },
    { tag: 2, type: 5, value: degrees(lat) },
    { tag: 3, type: 2, value: lon < 0 ? 'W' : 'E' },
    { tag: 4, type: 5, value: degrees(lon) },
  ];
  const ifd0Entries = [
    { tag: 0x010f, type: 2, value: make },
    { tag: 0x0110, type: 2, value: model },
    { tag: 0x0132, type: 2, value: dateTime },
    { tag: 0x8825, type: 4, value: 0 },
  ];
  // Lay IFD0 out once to learn its size, then point its GPS entry just past it.
  const ifd0Size = writeIfd(ifd0Entries, 8).length;
  ifd0Entries[3].value = 8 + ifd0Size;
  const ifd0 = writeIfd(ifd0Entries, 8);
  const gps = writeIfd(gpsEntries, 8 + ifd0.length);
  return concat([header, ifd0, gps]);
}

/** Inserts an EXIF APP1 segment right after a JPEG's start-of-image marker. */
export function addExifToJpeg(jpeg, options) {
  const tiff = buildTiff(options);
  const body = concat([new TextEncoder().encode('Exif\0\0'), tiff]);
  const segment = new Uint8Array(4 + body.length);
  segment[0] = 0xff;
  segment[1] = 0xe1;
  segment[2] = (body.length + 2) >> 8;
  segment[3] = (body.length + 2) & 0xff;
  segment.set(body, 4);
  return concat([jpeg.subarray(0, 2), segment, jpeg.subarray(2)]);
}
