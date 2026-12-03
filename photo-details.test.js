import assert from 'node:assert/strict';
import { test } from 'node:test';
import { exifSegment } from './fixtures/exif.js';
import { readPhotoDetails } from './photo-details.js';

const jpeg = exifSegment('2019:08:09 03:00:00', '2014:05:06 11:22:33', '2012:02:29 00:00:00');
const withExif = (lastModified, segment = jpeg) => new File([Uint8Array.of(255, 216), segment, Uint8Array.of(255, 217)], 'Hike.final.jpg', {
  type: 'image/jpeg', lastModified,
});

test('chooses the oldest valid EXIF or file date, preserving the camera calendar day', async (t) => {
  // exifr uses FileReader in browsers; Node's Blob implements arrayBuffer directly.
  if (!globalThis.FileReader) {
    globalThis.FileReader = class {
      readAsArrayBuffer(blob) {
        blob.arrayBuffer().then(result => {
          this.result = result;
          this.onloadend();
        }, error => this.onerror(error));
      }
    };
    t.after(() => { delete globalThis.FileReader; });
  }
  assert.deepEqual(await readPhotoDetails(withExif(new Date(2022, 7, 9).getTime())), {
    title: 'Hike.final', date: '2012-02-29', time: '00:00', fromExif: true,
  });
  assert.deepEqual(await readPhotoDetails(withExif(new Date(2010, 6, 8, 15, 24).getTime())), {
    title: 'Hike.final', date: '2010-07-08', time: '15:24', fromExif: false,
  });
  assert.deepEqual(await readPhotoDetails(withExif(new Date(2012, 1, 29, 0, 5).getTime())), {
    title: 'Hike.final', date: '2012-02-29', time: '00:00', fromExif: true,
  });
  const zoned = exifSegment('2019:08:09 03:00:00', '2014:05:06 11:22:33', '2017:02:09 00:00:00', '+05:00');
  assert.deepEqual(await readPhotoDetails(withExif(Date.UTC(2014, 4, 6, 7), zoned)), {
    title: 'Hike.final', date: '2014-05-06', time: '11:22', fromExif: true,
  });
});

test('keeps the filename and file date when EXIF is missing or unreadable', async () => {
  const malformed = new File(['not parseable'], 'Sunny day.png', { lastModified: new Date(2020, 0, 3, 5, 9).getTime() });
  assert.deepEqual(await readPhotoDetails(malformed), { title: 'Sunny day', date: '2020-01-03', time: '05:09', fromExif: false });
});
