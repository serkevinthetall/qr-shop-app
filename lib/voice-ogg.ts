/**
 * Minimal Ogg Opus mux/demux for chat voice notes.
 * Granule positions are in 48 kHz samples, as required by RFC 7845.
 */

const OGG_CRC_POLY = 0x04c11db7;

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i += 1) {
    let r = i << 24;
    for (let bit = 0; bit < 8; bit += 1) {
      r = r & 0x80000000 ? ((r << 1) ^ OGG_CRC_POLY) >>> 0 : (r << 1) >>> 0;
    }
    table[i] = r >>> 0;
  }
  return table;
})();

function oggCrc(bytes: Uint8Array): number {
  let crc = 0;
  for (let i = 0; i < bytes.length; i += 1) {
    crc = ((crc << 8) ^ CRC_TABLE[((crc >>> 24) ^ bytes[i]) & 0xff]) >>> 0;
  }
  return crc >>> 0;
}

function writeUint32LE(view: DataView, offset: number, value: number) {
  view.setUint32(offset, value >>> 0, true);
}

function writeUint64LE(view: DataView, offset: number, value: number) {
  const low = value >>> 0;
  const high = Math.floor(value / 0x100000000) >>> 0;
  view.setUint32(offset, low, true);
  view.setUint32(offset + 4, high, true);
}

function packetSegments(packet: Uint8Array): number[] {
  const segs: number[] = [];
  let left = packet.length;
  while (left >= 255) {
    segs.push(255);
    left -= 255;
  }
  segs.push(left);
  return segs;
}

function buildPage(
  packet: Uint8Array,
  headerType: number,
  granule: number,
  serial: number,
  sequence: number,
): Uint8Array {
  const segs = packetSegments(packet);
  const page = new Uint8Array(27 + segs.length + packet.length);
  page.set([0x4f, 0x67, 0x67, 0x53], 0); // OggS
  page[4] = 0;
  page[5] = headerType;
  const view = new DataView(page.buffer);
  writeUint64LE(view, 6, granule);
  writeUint32LE(view, 14, serial);
  writeUint32LE(view, 18, sequence);
  writeUint32LE(view, 22, 0);
  page[26] = segs.length;
  page.set(segs, 27);
  page.set(packet, 27 + segs.length);
  writeUint32LE(view, 22, oggCrc(page));
  return page;
}

function concat(parts: Uint8Array[]): Uint8Array<ArrayBuffer> {
  const total = parts.reduce((sum, part) => sum + part.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

function opusHead(sampleRate: number, channels: number, preSkip: number): Uint8Array {
  const packet = new Uint8Array(19);
  packet.set([0x4f, 0x70, 0x75, 0x73, 0x48, 0x65, 0x61, 0x64], 0); // OpusHead
  packet[8] = 1;
  packet[9] = channels;
  const view = new DataView(packet.buffer);
  view.setUint16(10, preSkip, true);
  view.setUint32(12, sampleRate, true);
  view.setUint16(16, 0, true);
  packet[18] = 0;
  return packet;
}

function opusTags(): Uint8Array {
  const vendor = new TextEncoder().encode("QRShop");
  const packet = new Uint8Array(8 + 4 + vendor.length + 4);
  packet.set([0x4f, 0x70, 0x75, 0x73, 0x54, 0x61, 0x67, 0x73], 0); // OpusTags
  const view = new DataView(packet.buffer);
  view.setUint32(8, vendor.length, true);
  packet.set(vendor, 12);
  view.setUint32(12 + vendor.length, 0, true);
  return packet;
}

export function muxOggOpus(
  packets: Uint8Array[],
  sampleRate: number,
  channels: number,
  frameSamples48k: number,
  preSkip = 312,
): Uint8Array {
  const serial = 0x51525348; // QRSH
  const pages: Uint8Array[] = [
    buildPage(opusHead(sampleRate, channels, preSkip), 0x02, 0, serial, 0),
    buildPage(opusTags(), 0x00, 0, serial, 1),
  ];
  let granule = preSkip;
  packets.forEach((packet, index) => {
    granule += frameSamples48k;
    const last = index === packets.length - 1;
    pages.push(buildPage(packet, last ? 0x04 : 0x00, granule, serial, index + 2));
  });
  return concat(pages);
}

export function demuxOggOpus(bytes: Uint8Array): Uint8Array[] {
  const packets: Uint8Array[] = [];
  let offset = 0;
  let pending: Uint8Array = new Uint8Array(0);
  while (offset + 27 <= bytes.length) {
    if (
      bytes[offset] !== 0x4f ||
      bytes[offset + 1] !== 0x67 ||
      bytes[offset + 2] !== 0x67 ||
      bytes[offset + 3] !== 0x53
    ) {
      throw new Error("Invalid Ogg Opus file");
    }
    const segCount = bytes[offset + 26];
    const tableStart = offset + 27;
    const dataStart = tableStart + segCount;
    if (dataStart > bytes.length) throw new Error("Invalid Ogg Opus file");
    let dataOffset = dataStart;
    let packetLen = pending.length;
    const chunks: Uint8Array[] = pending.length ? [pending] : [];
    for (let i = 0; i < segCount; i += 1) {
      const size = bytes[tableStart + i];
      chunks.push(bytes.subarray(dataOffset, dataOffset + size));
      packetLen += size;
      dataOffset += size;
      if (size < 255) {
        const packet = concat(chunks);
        const head = String.fromCharCode(...packet.subarray(0, 8));
        if (head !== "OpusHead" && head !== "OpusTags") packets.push(new Uint8Array(packet));
        chunks.length = 0;
        packetLen = 0;
      }
    }
    pending = packetLen ? concat(chunks) : new Uint8Array(0);
    offset = dataOffset;
  }
  return packets;
}

export function isOggOpus(bytes: Uint8Array): boolean {
  if (bytes.length < 36) return false;
  const ogg =
    bytes[0] === 0x4f && bytes[1] === 0x67 && bytes[2] === 0x67 && bytes[3] === 0x53;
  if (!ogg) return false;
  const text = String.fromCharCode(...bytes.subarray(28, 36));
  return text === "OpusHead";
}
