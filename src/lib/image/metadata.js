/**
 * Reads the metadata embedded in a JPEG, PNG or WebP file: EXIF (including GPS location),
 * XMP, IPTC, text chunks, comments and colour profiles.
 *
 * shushot uses it to tell people what an export will remove, and the tests use it to check
 * that exports carry none of it. It only reads; it never changes a file.
 *
 * Returns { format, items, gps }:
 *   format  'jpeg', 'png', 'webp', 'gif' or 'unknown'
 *   items   [{ key, label }], one per kind of metadata found, without duplicates
 *   gps     { lat, lon } in decimal degrees when the EXIF has a position, else null
 */
export function inspectMetadata(input) {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  const result = { format: 'unknown', items: [], gps: null };
  const add = (key, label) => {
    if (!result.items.some((item) => item.key === key)) result.items.push({ key, label });
  };
  try {
    if (bytes[0] === 0xff && bytes[1] === 0xd8) {
      result.format = 'jpeg';
      readJpeg(bytes, add, result);
    } else if (ascii(bytes, 1, 3) === 'PNG') {
      result.format = 'png';
      readPng(bytes, add, result);
    } else if (ascii(bytes, 0, 4) === 'RIFF' && ascii(bytes, 8, 4) === 'WEBP') {
      result.format = 'webp';
      readWebp(bytes, add, result);
    } else if (ascii(bytes, 0, 3) === 'GIF') {
      result.format = 'gif';
    }
  } catch {
    // A truncated or malformed file: report what was read before the damage.
  }
  return result;
}

export const METADATA_LABELS = {
  gps: 'GPS location',
  camera: 'Camera make and model',
  datetime: 'Date and time',
  software: 'Software name',
  owner: 'Owner or serial number',
  author: 'Author or copyright',
  exif: 'Other EXIF data',
  xmp: 'XMP metadata',
  iptc: 'IPTC metadata',
  comment: 'Embedded comment',
  text: 'Embedded text',
  icc: 'Colour profile',
};

function ascii(bytes, start, length) {
  let out = '';
  for (let i = start; i < start + length && i < bytes.length; i += 1) out += String.fromCharCode(bytes[i]);
  return out;
}

function u16be(bytes, i) {
  return (bytes[i] << 8) | bytes[i + 1];
}

function u32be(bytes, i) {
  return ((bytes[i] << 24) >>> 0) + (bytes[i + 1] << 16) + (bytes[i + 2] << 8) + bytes[i + 3];
}

function readJpeg(bytes, add, result) {
  let i = 2;
  while (i + 4 <= bytes.length) {
    if (bytes[i] !== 0xff) break;
    const marker = bytes[i + 1];
    if (marker === 0xd8 || (marker >= 0xd0 && marker <= 0xd7) || marker === 0x01) {
      i += 2;
      continue;
    }
    // Start of scan: compressed image data follows, and no metadata comes after it.
    if (marker === 0xda || marker === 0xd9) break;
    const length = u16be(bytes, i + 2);
    const start = i + 4;
    const body = bytes.subarray(start, i + 2 + length);
    if (marker === 0xe1 && ascii(body, 0, 6) === 'Exif\0\0') readTiff(body.subarray(6), add, result);
    else if (marker === 0xe1 && ascii(body, 0, 28) === 'http://ns.adobe.com/xap/1.0/')
      add('xmp', METADATA_LABELS.xmp);
    else if (marker === 0xed) add('iptc', METADATA_LABELS.iptc);
    else if (marker === 0xe2 && ascii(body, 0, 11) === 'ICC_PROFILE') add('icc', METADATA_LABELS.icc);
    else if (marker === 0xfe) add('comment', METADATA_LABELS.comment);
    i += 2 + length;
  }
}

function readPng(bytes, add, result) {
  let i = 8;
  while (i + 8 <= bytes.length) {
    const length = u32be(bytes, i);
    const type = ascii(bytes, i + 4, 4);
    const data = bytes.subarray(i + 8, i + 8 + length);
    if (type === 'eXIf') readTiff(data, add, result);
    else if (type === 'tEXt' || type === 'iTXt' || type === 'zTXt') {
      const keyword = ascii(data, 0, Math.min(79, data.indexOf(0) < 0 ? data.length : data.indexOf(0)));
      if (keyword === 'XML:com.adobe.xmp') add('xmp', METADATA_LABELS.xmp);
      else add('text', METADATA_LABELS.text);
    } else if (type === 'tIME') add('datetime', METADATA_LABELS.datetime);
    else if (type === 'iCCP') add('icc', METADATA_LABELS.icc);
    else if (type === 'IEND') break;
    i += 12 + length;
  }
}

function readWebp(bytes, add, result) {
  let i = 12;
  while (i + 8 <= bytes.length) {
    const type = ascii(bytes, i, 4);
    const length = bytes[i + 4] | (bytes[i + 5] << 8) | (bytes[i + 6] << 16) | (bytes[i + 7] << 24);
    const data = bytes.subarray(i + 8, i + 8 + length);
    if (type === 'EXIF') readTiff(ascii(data, 0, 6) === 'Exif\0\0' ? data.subarray(6) : data, add, result);
    else if (type === 'XMP ') add('xmp', METADATA_LABELS.xmp);
    else if (type === 'ICCP') add('icc', METADATA_LABELS.icc);
    i += 8 + length + (length % 2);
  }
}

const IFD0_TAGS = {
  0x010f: 'camera',
  0x0110: 'camera',
  0x0131: 'software',
  0x0132: 'datetime',
  0x013b: 'author',
  0x8298: 'author',
};
const EXIF_TAGS = {
  0x9003: 'datetime',
  0x9004: 'datetime',
  0xa430: 'owner',
  0xa431: 'owner',
  0xa435: 'owner',
};
const EXIF_POINTER = 0x8769;
const GPS_POINTER = 0x8825;

// Parses a TIFF structure (the body of an EXIF block) for the tags that matter to privacy.
function readTiff(tiff, add, result) {
  const order = ascii(tiff, 0, 2);
  if (order !== 'II' && order !== 'MM') return;
  const little = order === 'II';
  const view = new DataView(tiff.buffer, tiff.byteOffset, tiff.byteLength);
  const u16 = (o) => view.getUint16(o, little);
  const u32 = (o) => view.getUint32(o, little);
  const entries = (offset) => {
    const count = u16(offset);
    const list = [];
    for (let k = 0; k < count; k += 1) {
      const at = offset + 2 + k * 12;
      list.push({ tag: u16(at), type: u16(at + 2), count: u32(at + 4), at: at + 8 });
    }
    return list;
  };

  let found = false;
  const ifd0 = entries(u32(4));
  for (const entry of ifd0) {
    found = true;
    if (IFD0_TAGS[entry.tag]) add(IFD0_TAGS[entry.tag], METADATA_LABELS[IFD0_TAGS[entry.tag]]);
    if (entry.tag === EXIF_POINTER) {
      for (const sub of entries(u32(entry.at))) {
        if (EXIF_TAGS[sub.tag]) add(EXIF_TAGS[sub.tag], METADATA_LABELS[EXIF_TAGS[sub.tag]]);
      }
    }
    if (entry.tag === GPS_POINTER) {
      const gps = {};
      for (const sub of entries(u32(entry.at))) {
        if (sub.tag === 1 || sub.tag === 3) gps[sub.tag] = String.fromCharCode(view.getUint8(sub.at));
        if ((sub.tag === 2 || sub.tag === 4) && sub.type === 5 && sub.count === 3) {
          const base = u32(sub.at);
          const part = (n) => u32(base + n * 8) / (u32(base + n * 8 + 4) || 1);
          gps[sub.tag] = part(0) + part(1) / 60 + part(2) / 3600;
        }
      }
      if (gps[2] !== undefined && gps[4] !== undefined) {
        result.gps = {
          lat: gps[1] === 'S' ? -gps[2] : gps[2],
          lon: gps[3] === 'W' ? -gps[4] : gps[4],
        };
      }
      add('gps', METADATA_LABELS.gps);
    }
  }
  if (found) add('exif', METADATA_LABELS.exif);
}
