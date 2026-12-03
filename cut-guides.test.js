import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cutGuides } from './cut-guides.js';
import { planGrid } from './layout.js';

const mark = (fromX, fromY, toX, toY) => ({ fromX, fromY, toX, toY });
const photo = (imageX, imageY, imageWidth, imageHeight) => ({ imageX, imageY, imageWidth, imageHeight });

test('marks meet the actual corners of padded, rotated and unaligned photos', () => {
  const plan = planGrid([{ width: 400, height: 200 }, { width: 400, height: 400 }], {
    pageWidth: 100, pageHeight: 75, pictureWidth: 40, pictureHeight: 50,
    margin: 5, gap: 5, padding: 5, autoRotate: true, guides: true,
  });
  const page = plan.pages[0];
  const [rotated, square] = page.placements;
  assert.equal(rotated.rotation, 90);
  assert.notEqual(rotated.imageY, square.imageY);
  const marks = cutGuides(page, plan.pageWidth, plan.pageHeight);
  const expected = [];
  for (const { imageX: x, imageY: y, imageWidth: w, imageHeight: h } of page.placements) {
    for (const [cx, dx] of [[x, -3], [x + w, 3]]) {
      for (const [cy, dy] of [[y, -3], [y + h, 3]]) {
        expected.push(mark(cx + dx, cy, cx, cy), mark(cx, cy + dy, cx, cy));
      }
    }
  }
  assert.deepEqual(marks, expected);
});

test('marks stop at page edges and before neighboring photos', () => {
  const page = { placements: [photo(1, 0, 9, 10), photo(12, 0, 8, 10)] };
  const marks = cutGuides(page, 20, 15);
  assert.deepEqual(marks.filter(({ toX, toY }) => toX === 10 && toY === 0), [mark(11.9, 0, 10, 0)]);
  assert.deepEqual(marks.filter(({ toX, toY }) => toX === 1 && toY === 0), [mark(0, 0, 1, 0)]);
  assert.deepEqual(marks.filter(({ toX, toY }) => toX === 20 && toY === 10), [mark(20, 13, 20, 10)]);
  const tight = cutGuides({ placements: [photo(0, 0, 10, 10), photo(10, 0, 10, 10)] }, 20, 10);
  assert.deepEqual(tight, []);
});
