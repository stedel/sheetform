import assert from 'node:assert/strict';
import { test } from 'node:test';
import { planGrid } from './layout.js';
import { transformPhoto } from './photo-transform.js';

const frame = { x: 0, y: 0, width: 100, height: 100 };
const fitted = { imageX: 25, imageY: 40, imageWidth: 50, imageHeight: 20, rotation: 0 };
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-8, `${a} ≠ ${b}`);

test('moves, scales, and turns around the transformed photo center without changing aspect ratio', () => {
  const photo = transformPhoto(frame, fitted, { offsetX: 0.1, offsetY: -0.05, scale: 1.5, degrees: 30 });
  assert.deepEqual(photo.paint, { centerX: 60, centerY: 45, width: 75, height: 30, rotation: 30, crop: frame });
  near(photo.imageWidth, 75 * Math.cos(Math.PI / 6) + 30 * Math.sin(Math.PI / 6));
  near(photo.imageHeight, 75 * Math.sin(Math.PI / 6) + 30 * Math.cos(Math.PI / 6));
  near(photo.imageX + photo.imageWidth / 2, 60);
  near(photo.imageY + photo.imageHeight / 2, 45);
});

test('a crop covers the padded frame, using the pixels inside a rotated selection', () => {
  const square = { imageX: 30, imageY: 30, imageWidth: 40, imageHeight: 40, rotation: 0 };
  const photo = transformPhoto(frame, square, { degrees: 45, crop: { x: 0.3, y: 0.3, width: 0.08, height: 0.08 } });
  const corner = 100 - Math.sqrt(800) - 38;
  near(photo.paint.zoom, 300 / (38 - corner));
  near(photo.imageX, 0);
  near(photo.imageY, 0);
  near(photo.imageWidth, 100);
  near(photo.imageHeight, 100);
});

test('cropped photos fill the frame without stretching and retain a source preview', () => {
  const photo = transformPhoto(frame, fitted, { crop: { x: 0.4, y: 0.42, width: 0.2, height: 0.12 } });
  near(photo.paint.zoom, 100 / 12);
  near(photo.paint.width / photo.paint.height, 2.5);
  assert.deepEqual(photo.paint.crop, frame);
  assert.deepEqual([photo.imageX, photo.imageY, photo.imageWidth, photo.imageHeight], [0, 0, 100, 100]);
  assert.deepEqual(photo.cropSource, transformPhoto(frame, fitted, {}));
});

test('a crop containing no visible pixels remains empty rather than zooming an empty selection', () => {
  const photo = transformPhoto(frame, fitted, { crop: { x: 0, y: 0, width: 0.1, height: 0.1 } });
  assert.equal(photo.imageWidth, 0);
  assert.equal(photo.imageHeight, 0);
  assert.equal(photo.cropSource.imageWidth, 50);
});

test('edits retain grid positions, clip at padding, and are snapshotted for the renderer', () => {
  const settings = { pageWidth: 70, pageHeight: 100, pictureWidth: 60, pictureHeight: 90, margin: 5, gap: 0,
    padding: 5, autoRotate: true, guides: true };
  const photo = { width: 80, height: 50 };
  const [unmodified] = planGrid([photo], settings).pages[0].placements;
  assert.equal(unmodified.rotation, 90);
  photo.edit = { scale: 8, degrees: 17.5, crop: { x: 0.2, y: 0.25, width: 1, height: 1 } };
  const [edited] = planGrid([photo], settings).pages[0].placements;
  assert.deepEqual(edited.frame, { x: 10, y: 10, width: 50, height: 80 });
  assert.deepEqual([edited.x, edited.y, edited.width, edited.height], [unmodified.x, unmodified.y, unmodified.width, unmodified.height]);
  assert.equal(edited.rotation, 107.5);
  assert.deepEqual(edited.paint.crop, edited.frame);
  near(edited.paint.zoom, 4 / 3);
  near(edited.imageWidth, 50);
  near(edited.imageHeight, 80);
  photo.edit.degrees = 0;
  assert.equal(edited.rotation, 107.5);
});
