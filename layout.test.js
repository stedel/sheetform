import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fitPictureToPage, planGrid, planOutput } from './layout.js';

const a4 = {
  pageWidth: 210, pageHeight: 297, pictureWidth: 50, pictureHeight: 70,
  margin: 8, padding: 2, gap: 4, collectionText: '', guides: false, autoRotate: false,
};
const landscape = { width: 400, height: 200 };

test('paginates A4 photos in order and uses the same slot origin on every page', () => {
  const pictures = Array.from({ length: 10 }, (_, index) => ({ ...landscape, name: String(index) }));
  const plan = planGrid(pictures, { ...a4, guides: true, collectionText: 'Printed in December' });
  assert.deepEqual([plan.pageWidth, plan.pageHeight, plan.columns, plan.rows], [210, 297, 3, 3]);
  assert.equal(plan.guides, true);
  assert.deepEqual(plan.pages.map(page => page.placements.length), [9, 1]);
  assert.deepEqual(plan.pages.flatMap(page => page.placements.map(slot => slot.image)), pictures);
  assert.equal(plan.pages[0].placements[0].x, plan.pages[1].placements[0].x);
  assert.equal(plan.pages[0].placements[0].y, plan.pages[1].placements[0].y);
  for (const page of plan.pages) {
    assert.equal(page.header.text, 'Printed in December');
    for (const cell of page.placements) assert.ok(page.header.y + page.header.height <= cell.imageY);
  }
});

test('collection text uses the top padding and leaves an exact-fit grid unchanged', () => {
  const settings = { ...a4, pageWidth: 205, pageHeight: 280, pictureWidth: 65, pictureHeight: 90,
    margin: 3, padding: 2, gap: 2 };
  const images = Array.from({ length: 10 }, () => ({ width: 61, height: 86 }));
  const before = planGrid(images, settings);
  const titled = planGrid(images, { ...settings, collectionText: 'Small text' });
  assert.deepEqual(titled.pages.map(({ placements }) => placements), before.pages.map(({ placements }) => placements));
  assert.deepEqual(titled.pages.map(({ placements }) => placements.length), [9, 1]);
  for (const { header } of titled.pages) {
    assert.deepEqual(header, { text: 'Small text', x: 3, y: 3, width: 199, height: 2 });
  }
});

test('collection text still does not reserve space on a page filled edge to edge', () => {
  const settings = { ...a4, pageWidth: 65, pageHeight: 90, pictureWidth: 65, pictureHeight: 90,
    margin: 0, padding: 0, gap: 0 };
  const images = [{ width: 65, height: 90 }];
  const [before] = planGrid(images, settings).pages;
  const [{ placements, header }] = planGrid(images, { ...settings, collectionText: 'Small text' }).pages;
  assert.deepEqual(placements, before.placements);
  assert.equal(header.y, 0);
});

test('makes 10 x 15 cm pages and swaps the box orientation when more fit', () => {
  const custom = {
    ...a4, pageWidth: 100, pageHeight: 150, pictureWidth: 70, pictureHeight: 45,
    margin: 3, gap: 2, padding: 0,
  };
  const photos = Array.from({ length: 4 }, () => landscape);
  assert.equal(planGrid(photos, custom).pages.length, 2);
  const rotated = planGrid(photos, { ...custom, autoRotate: true });
  assert.deepEqual([rotated.pageWidth, rotated.pageHeight, rotated.columns, rotated.rows], [100, 150, 2, 2]);
  assert.equal(rotated.pages.length, 1);
  assert.deepEqual([rotated.cellWidth, rotated.cellHeight], [45, 70]);
});

test('turns an individual picture only when it improves fit, preserving aspect ratio and padding', () => {
  const settings = { ...a4, pageWidth: 60, pageHeight: 80, margin: 5 };
  const portrait = { width: 200, height: 400 };
  const unturned = planGrid([landscape], settings).pages[0].placements[0];
  const [turned] = planGrid([landscape], { ...settings, autoRotate: true }).pages[0].placements;
  const [upright] = planGrid([portrait], { ...settings, autoRotate: true }).pages[0].placements;
  assert.equal(unturned.rotation, 0);
  assert.equal(turned.rotation, 90);
  assert.equal(upright.rotation, 0);
  assert.equal(turned.imageWidth, 33);
  assert.equal(turned.imageHeight, 66);
  assert.equal(turned.imageY - turned.y, 2);
});

test('honors exact decimal fits and reports unprintable settings', () => {
  const decimal = { ...a4, pageWidth: 30.3, pictureWidth: 10.1, gap: 0, margin: 0 };
  const plan = planGrid([], decimal);
  assert.equal(plan.columns, 3);
  assert.deepEqual(plan.pages, []);
  assert.throws(() => planGrid([], { ...a4, pageHeight: NaN }), /Page height/);
  assert.throws(() => planGrid([], { ...a4, padding: 25 }), /padding leaves no room/);
  assert.throws(() => planGrid([], { ...a4, margin: 100 }), /No pictures fit/);
  assert.throws(() => planGrid([{ width: 0, height: 100, name: 'broken.png' }], a4), /broken.png/);
});

const portrait = { width: 40, height: 50, details: { title: 'Family', date: '2017-09-10', time: '17:02', fromExif: true } };

test('uses the margin when photos fit edge to edge, without changing placements', () => {
  const settings = { ...a4, pageWidth: 50, pageHeight: 160, pictureWidth: 40, pictureHeight: 50, margin: 5, gap: 0, padding: 0 };
  const images = [portrait, portrait, portrait];
  const before = planGrid(images, settings);
  const plan = planGrid(images, { ...settings, showPhotoDetails: true });
  const [{ placements, captions }] = plan.pages;
  assert.deepEqual(placements, before.pages[0].placements);
  assert.equal(plan.omittedCaptions, 1);
  assert.equal(captions.length, 2);
  assert.equal(captions[0].timestamp, '2017-09-10 17:02');
  assert.ok(captions[0].y + captions[0].height < placements[0].imageY);
  assert.ok(captions[1].y > placements[2].imageY + placements[2].imageHeight);
  assert.ok(captions[1].y + captions[1].height <= plan.pageHeight);
});

test('uses padding without a margin and disables captions when both are zero', () => {
  const settings = { ...a4, pageWidth: 40, pageHeight: 50, pictureWidth: 40, pictureHeight: 50, margin: 0, gap: 0,
    padding: 4, showPhotoDetails: true, collectionText: 'Print!', guides: true };
  const [{ placements: [cell], captions: [caption] }] = planGrid([portrait], settings).pages;
  assert.ok(caption.y > cell.imageY + cell.imageHeight);
  assert.equal(caption.title, 'Family');
  const disabled = planGrid([portrait], { ...settings, padding: 0 });
  assert.deepEqual(disabled.pages[0].captions, []);
  assert.equal(disabled.omittedCaptions, 0);
});

test('details fit between rows at the default padding and spacing', () => {
  const settings = { ...a4, pictureWidth: 65, pictureHeight: 90, margin: 3, padding: 2, gap: 2,
    showPhotoDetails: true, collectionText: 'Print!' };
  const image = { ...portrait, width: 61, height: 86 };
  const plan = planGrid(Array(9).fill(image), settings);
  assert.equal(plan.omittedCaptions, 0);
  assert.equal(plan.pages[0].captions.length, 9);
});

test('marks file timestamps, and fits a full timestamp on its own line in narrow spaces', () => {
  const image = { ...portrait, details: { ...portrait.details, fromExif: false } };
  const settings = { ...a4, pageWidth: 30, pageHeight: 65, pictureWidth: 30, pictureHeight: 50, margin: 0,
    padding: 2, showPhotoDetails: true };
  const [{ captions: [caption] }] = planGrid([image], settings).pages;
  assert.equal(caption.timestamp, '2017-09-10 17:02 (?)');
  assert.equal(caption.lines, 2);
});

test('fit to page repairs an oversized picture box and can also enlarge a small one', () => {
  const settings = { ...a4, pictureWidth: 210, pictureHeight: 297, margin: 3, padding: 2, gap: 2,
    collectionText: 'Summer', showPhotoDetails: true, autoRotate: true };
  assert.throws(() => planGrid([portrait], settings), /No pictures fit/);
  const fitted = fitPictureToPage(settings, { keepText: true });
  assert.deepEqual(fitted, { pictureWidth: 204, pictureHeight: 291 });
  assert.deepEqual(fitPictureToPage({ ...settings, pictureWidth: 65, pictureHeight: 90 }), fitted);
  const plan = planGrid([portrait, portrait], { ...settings, ...fitted });
  assert.equal(plan.pages.length, 2);
  for (const { placements: [photo], captions: [caption], header } of plan.pages) {
    assert.equal(header.text, 'Summer');
    assert.equal(caption.title, 'Family');
    assert.equal(photo.imageWidth / photo.imageHeight, 40 / 50);
  }
});

test('fit to page only leaves extra room for text when needed', () => {
  const settings = { ...a4, margin: 1, padding: 1, gap: 2, collectionText: 'Summer', showPhotoDetails: true };
  const withText = fitPictureToPage(settings);
  const withoutText = fitPictureToPage(settings, { keepText: false });
  assert.deepEqual(withText, { pictureWidth: 208, pictureHeight: 293 });
  assert.deepEqual(withoutText, { pictureWidth: 208, pictureHeight: 295 });
  const fullHeightPhoto = { ...portrait, width: 206, height: 291 };
  const [{ header, placements: [photo], captions: [caption] }] = planGrid([fullHeightPhoto], { ...settings, ...withText }).pages;
  assert.ok(header.y + header.height <= photo.imageY);
  assert.ok(caption.y > photo.imageY + photo.imageHeight);
  assert.ok(caption.y + caption.height <= settings.pageHeight);
  assert.throws(() => fitPictureToPage({ ...settings, margin: 110 }, { keepText: false }), /Not enough printable area/);
});

test('excluded pictures are packed onto preview-only pages at the end and can be restored in original order', () => {
  const settings = { ...a4, pageWidth: 120, pageHeight: 90, margin: 10, padding: 2, gap: 0 };
  const images = ['A', 'B', 'C', 'D', 'E'].map(name => ({ ...portrait, name }));
  images[1].excluded = true;
  images[1].edit = { degrees: 23 };
  images[3].excluded = true;
  const names = plan => plan.pages.map(page => page.placements.map(({ image }) => image.name));
  const { output, preview, excludedCount } = planOutput(images, settings);
  assert.equal(excludedCount, 2);
  assert.deepEqual(names(output), [['A', 'C'], ['E']]);
  assert.deepEqual(names(preview), [['A', 'C'], ['E'], ['B', 'D']]);
  assert.deepEqual(preview.pages.map(page => Boolean(page.excluded)), [false, false, true]);
  assert.equal(preview.pages[2].placements[0].rotation, 23);

  images[1].excluded = false;
  const restored = planOutput(images, settings);
  assert.deepEqual(names(restored.output), [['A', 'B'], ['C', 'E']]);
  assert.deepEqual(names(restored.preview), [['A', 'B'], ['C', 'E'], ['D']]);
  assert.equal(restored.output.pages[0].placements[1].rotation, 23);
});

test('with every picture excluded there are preview pages but nothing to export', () => {
  const images = [{ ...portrait, excluded: true }];
  const { output, preview, excludedCount } = planOutput(images, a4);
  assert.equal(excludedCount, 1);
  assert.equal(output.pages.length, 0);
  assert.equal(preview.pages.length, 1);
  assert.equal(preview.pages[0].excluded, true);
  assert.equal(preview.pages[0].placements[0].image, images[0]);
});
