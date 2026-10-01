/** Reads duration from an MP4 mvhd box. Returns null when the buffer is not a readable MP4. */
export function readMp4DurationSeconds(buffer: Buffer | undefined): number | null {
  if (!buffer || buffer.length < 8) return null;

  const walk = (start: number, end: number): number | null => {
    let offset = start;
    while (offset + 8 <= end) {
      const size32 = buffer.readUInt32BE(offset);
      const type = buffer.toString('latin1', offset + 4, offset + 8);
      let header = 8;
      let size = size32;
      if (size32 === 1) {
        if (offset + 16 > end) return null;
        const large = buffer.readBigUInt64BE(offset + 8);
        if (large > BigInt(Number.MAX_SAFE_INTEGER)) return null;
        size = Number(large);
        header = 16;
      } else if (size32 === 0) {
        size = end - offset;
      }
      if (size < header || offset + size > end) return null;

      const contentStart = offset + header;
      const contentEnd = offset + size;
      if (type === 'moov' || type === 'trak' || type === 'mdia') {
        const found = walk(contentStart, contentEnd);
        if (found !== null) return found;
      } else if (type === 'mvhd' && contentStart < buffer.length) {
        const version = buffer.readUInt8(contentStart);
        if (version === 0 && contentStart + 20 <= buffer.length) {
          const timescale = buffer.readUInt32BE(contentStart + 12);
          const duration = buffer.readUInt32BE(contentStart + 16);
          if (timescale > 0) return duration / timescale;
        }
        if (version === 1 && contentStart + 32 <= buffer.length) {
          const timescale = buffer.readUInt32BE(contentStart + 20);
          const duration = Number(buffer.readBigUInt64BE(contentStart + 24));
          if (timescale > 0) return duration / timescale;
        }
      }
      offset += size;
    }
    return null;
  };

  return walk(0, buffer.length);
}
