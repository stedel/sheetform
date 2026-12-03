/** Generate a JPEG APP1 EXIF segment with one IFD0 date and two EXIF dates. */
export function exifSegment(modified, original, digitized, offsetOriginal = '') {
  const tiff = Buffer.alloc(147);
  tiff.write('II');
  tiff.writeUInt16LE(42, 2);
  tiff.writeUInt32LE(8, 4);
  tiff.writeUInt16LE(2, 8);
  tiff.writeUInt16LE(offsetOriginal ? 3 : 2, 38);
  function entry(at, tag, type, count, value) {
    tiff.writeUInt16LE(tag, at);
    tiff.writeUInt16LE(type, at + 2);
    tiff.writeUInt32LE(count, at + 4);
    tiff.writeUInt32LE(value, at + 8);
  }
  entry(10, 0x0132, 2, 20, 80);
  entry(22, 0x8769, 4, 1, 38);
  entry(40, 0x9003, 2, 20, 100);
  entry(52, 0x9004, 2, 20, 120);
  if (offsetOriginal) {
    entry(64, 0x9011, 2, 7, 140);
    tiff.write(offsetOriginal, 140);
  }
  tiff.write(modified, 80);
  tiff.write(original, 100);
  tiff.write(digitized, 120);
  const header = Buffer.from([0xff, 0xe1, 0, 0, 0x45, 0x78, 0x69, 0x66, 0, 0]);
  header.writeUInt16BE(header.length - 2 + tiff.length, 2);
  return Buffer.concat([header, tiff]);
}
