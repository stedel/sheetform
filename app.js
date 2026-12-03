import { fitPictureToPage, planOutput } from './layout.js';
import { drawPage, exportPdf, exportJpgs } from './render.js';
import { readPhotoDetails } from './photo-details.js';

const $ = (id) => document.getElementById(id);
const elements = {
  pagePreset: $('pagePreset'), pageWidth: $('pageWidth'), pageHeight: $('pageHeight'), swapPageSize: $('swapPageSize'),
  picturePreset: $('picturePreset'),
  pictureWidth: $('pictureWidth'), pictureHeight: $('pictureHeight'), margin: $('margin'),
  fitKeepText: $('fitKeepText'), fitRemoveText: $('fitRemoveText'),
  padding: $('padding'), gap: $('gap'), collectionText: $('collectionText'), guides: $('guides'),
  showPhotoDetails: $('showPhotoDetails'), omittedCaptionsNote: $('omittedCaptionsNote'),
  autoRotate: $('autoRotate'), fileInput: $('fileInput'), folderInput: $('folderInput'),
  uploadZone: $('uploadZone'), uploadSummary: $('uploadSummary'), imageCount: $('imageCount'),
  imageNames: $('imageNames'), clearImages: $('clearImages'), statusMessage: $('statusMessage'),
  previewStage: $('previewStage'), pageCanvas: $('pageCanvas'), emptyPreview: $('emptyPreview'),
  pageDimensions: $('pageDimensions'), pageCount: $('pageCount'), prevPage: $('prevPage'),
   nextPage: $('nextPage'), exportButton: $('exportButton'), exportJpgButton: $('exportJpgButton'), progressWrap: $('progressWrap'),
  progressBar: $('progressBar'), progressLabel: $('progressLabel'), previewStatus: $('previewStatus'),
  photoEditor: $('photoEditor'), photoOverlay: $('photoOverlay'), photoSelection: $('photoSelection'),
  photoScale: $('photoScale'), photoScaleValue: $('photoScaleValue'), photoRotation: $('photoRotation'),
  photoRotationSlider: $('photoRotationSlider'), photoMoveMode: $('photoMoveMode'), photoCropMode: $('photoCropMode'),
  decreasePhotoSize: $('decreasePhotoSize'), increasePhotoSize: $('increasePhotoSize'),
  decreasePhotoTurn: $('decreasePhotoTurn'), increasePhotoTurn: $('increasePhotoTurn'),
   resetPhotoEdit: $('resetPhotoEdit'), resetPhotoMove: $('resetPhotoMove'), resetPhotoSize: $('resetPhotoSize'),
   resetPhotoTurn: $('resetPhotoTurn'), togglePhotoOutput: $('togglePhotoOutput'), pageKindBadge: $('pageKindBadge'),
  jumpToExcluded: $('jumpToExcluded'), exclusionGuidance: $('exclusionGuidance'),
};

let images = [];
let plan = null;
let outputPlan = null;
let currentPage = 0;
let isExporting = false;
let loadSequence = 0;
// Keep the selected image object as the editor's identity seam for image actions.
let selectedImage = null;
let editorMode = 'move';
let activeGesture = null;
let overlaySignature = '';
const overlayImageIds = new WeakMap();
let nextOverlayImageId = 1;

const pagePresets = {
  a4: { width: 210, height: 297, name: 'A4' },
  a3: { width: 297, height: 420, name: 'A3' },
  photo: { width: 100, height: 150, name: 'PHOTO PAPER' },
};
const picturePresets = ['65x90', '90x130', '90x160', '100x100', '100x150', '130x180', '150x200', '200x250', '210x297'];

function showStatus(message = '', kind = '') {
  elements.statusMessage.textContent = message;
  elements.statusMessage.className = `status-message${kind ? ` ${kind}` : ''}`;
}

function readSettings() {
  const number = (input) => Number(input.value);
  return {
    pageWidth: number(elements.pageWidth),
    pageHeight: number(elements.pageHeight),
    pictureWidth: number(elements.pictureWidth),
    pictureHeight: number(elements.pictureHeight),
    margin: number(elements.margin),
    padding: number(elements.padding),
    gap: number(elements.gap),
    collectionText: elements.collectionText.value.trim(),
    guides: elements.guides.checked,
    autoRotate: elements.autoRotate.checked,
    showPhotoDetails: elements.showPhotoDetails.checked,
  };
}

function updatePhotoDetailsAvailability() {
  const hasSpace = Number(elements.margin.value) > 0 || Number(elements.padding.value) > 0;
  elements.showPhotoDetails.disabled = !hasSpace;
  elements.showPhotoDetails.closest('.check-option').classList.toggle('is-disabled', !hasSpace);
}

function updateOmittedCaptionsNote() {
  const omitted = outputPlan?.omittedCaptions || 0;
  const showNote = elements.showPhotoDetails.checked && omitted > 0;
  elements.omittedCaptionsNote.hidden = !showNote;
  elements.omittedCaptionsNote.textContent = showNote
    ? `${omitted} picture${omitted === 1 ? '' : 's'} won't have details shown. Increase picture padding or spacing to make room.`
    : '';
}

function excludedPageIndexes() {
  return (plan?.pages || []).flatMap((page, index) => page.excluded ? [index] : []);
}

function updateExclusionGuidance() {
  const excludedCount = images.filter((image) => image.excluded).length;
  const printableCount = images.length - excludedCount;
  const excludedPages = excludedPageIndexes();
  elements.jumpToExcluded.hidden = excludedCount === 0 || excludedPages.length === 0;
  elements.jumpToExcluded.textContent = `Review excluded · ${excludedCount}`;
  elements.pageKindBadge.hidden = !plan?.pages[currentPage]?.excluded;
  elements.exclusionGuidance.hidden = excludedCount === 0;
  if (!excludedCount) {
    elements.exclusionGuidance.textContent = '';
  } else if (!printableCount) {
    elements.exclusionGuidance.textContent = `All ${excludedCount} picture${excludedCount === 1 ? ' is' : 's are'} excluded. Restore a picture on the review page${excludedPages.length === 1 ? '' : 's'} to enable PDF and JPG export.`;
  } else {
    elements.exclusionGuidance.textContent = `${excludedCount} picture${excludedCount === 1 ? ' is' : 's are'} excluded from PDF and JPG output. Review excluded pages to restore them; they stay in your original picture order.`;
  }
}

function fitPaperToStage() {
  if (!plan) return;
  const stage = elements.previewStage.getBoundingClientRect();
  const scale = Math.min((stage.width - 48) / plan.pageWidth, (stage.height - 48) / plan.pageHeight);
  if (scale > 0) {
    const paper = elements.pageCanvas.parentElement;
    paper.style.width = `${plan.pageWidth * scale}px`;
    paper.style.height = `${plan.pageHeight * scale}px`;
  }
}

function renderCurrentPage() {
  const page = plan?.pages[currentPage];
  const count = plan?.pages.length || 0;
  const pageIsExcluded = Boolean(page?.excluded);
  elements.pageCount.innerHTML = count
    ? `PAGE <b>${currentPage + 1}</b> OF <b>${count}</b>${pageIsExcluded ? ' <span class="page-count-kind">· EXCLUDED</span>' : ''}`
    : 'PAGE <b>—</b> OF <b>—</b>';
  elements.prevPage.disabled = !count || currentPage === 0;
  elements.nextPage.disabled = !count || currentPage >= count - 1;
  elements.previewStatus.textContent = pageIsExcluded
    ? 'EXCLUDED PICTURES · PREVIEW ONLY'
    : outputPlan?.pages.length ? `${outputPlan.pages.length} PRINTABLE ${outputPlan.pages.length === 1 ? 'PAGE' : 'PAGES'}` : 'YOUR PAGE PREVIEW';
  elements.previewStage.classList.toggle('has-page', Boolean(page));
  let previewError = '';
  if (page) {
    try {
      fitPaperToStage();
      drawPage(elements.pageCanvas, plan, currentPage, editorMode === 'crop' && selectedImage
        ? { dpi: 120, cropSource: selectedImage }
        : { dpi: 120 });
    } catch (error) {
      elements.previewStage.classList.remove('has-page');
      previewError = error.message || 'This page could not be previewed.';
    }
  }
  updateExclusionGuidance();
  updatePhotoOverlay();
  const exportDisabled = !outputPlan?.pages.length || isExporting || !page || Boolean(previewError);
  elements.exportButton.disabled = exportDisabled;
  elements.exportJpgButton.disabled = exportDisabled;
  if (previewError) showStatus(previewError, 'error');
  return previewError;
}

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const editFor = (image) => image?.edit || {};

function getPlacementFrame(placement) {
  return placement.frame || { x: placement.x, y: placement.y, width: placement.width, height: placement.height };
}

function imageId(image) {
  if (!overlayImageIds.has(image)) overlayImageIds.set(image, nextOverlayImageId++);
  return overlayImageIds.get(image);
}

function updatePhotoOverlay() {
  const placements = plan?.pages[currentPage]?.placements || [];
  const signature = `${currentPage}|${plan?.pageWidth}|${plan?.pageHeight}|${placements.map((placement) => {
    const frame = getPlacementFrame(placement);
    return `${imageId(placement.image)}:${frame.x},${frame.y},${frame.width},${frame.height}`;
  }).join('|')}`;
  if (signature !== overlaySignature) {
    overlaySignature = signature;
    elements.photoOverlay.replaceChildren(...placements.flatMap((placement, index) => {
      const frame = getPlacementFrame(placement);
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'photo-hit-area';
      button.dataset.imageId = String(imageId(placement.image));
      button.setAttribute('aria-label', `Select picture ${index + 1}${placement.image.name ? `, ${placement.image.name.split('/').pop()}` : ''}`);
      button.style.left = `${frame.x / plan.pageWidth * 100}%`;
      button.style.top = `${frame.y / plan.pageHeight * 100}%`;
      button.style.width = `${frame.width / plan.pageWidth * 100}%`;
      button.style.height = `${frame.height / plan.pageHeight * 100}%`;
      button._image = placement.image;
      button._frame = frame;
      button._placement = placement;
      const crop = document.createElement('span');
      crop.className = 'crop-window';
      button.append(crop);
      const outputToggle = document.createElement('button');
      outputToggle.type = 'button';
      outputToggle.className = 'photo-box-output-toggle';
      outputToggle.dataset.imageId = String(imageId(placement.image));
      outputToggle.style.left = `${(frame.x + frame.width * 0.84) / plan.pageWidth * 100}%`;
      outputToggle.style.top = `${(frame.y + frame.height * 0.16) / plan.pageHeight * 100}%`;
      outputToggle.hidden = true;
      outputToggle._image = placement.image;
      outputToggle.setAttribute('aria-label', `Exclude picture ${index + 1} from output`);
      outputToggle.title = 'Exclude picture from output';
      return [button, outputToggle];
    }));
  }
  for (const button of elements.photoOverlay.children) {
    if (button.classList.contains('photo-box-output-toggle')) continue;
    const image = button._image;
    const selected = image === selectedImage;
    button.classList.toggle('is-selected', selected);
    button.classList.toggle('is-cropping', selected && editorMode === 'crop');
    const crop = editFor(image).crop;
    const cropWindow = button.firstElementChild;
    const draftCrop = activeGesture?.image === image && activeGesture.mode === 'crop'
      ? activeGesture.draftCrop
      : null;
    const visibleCrop = draftCrop || crop;
    cropWindow.hidden = !selected || editorMode !== 'crop' || !visibleCrop;
    if (visibleCrop) {
      cropWindow.style.left = `${visibleCrop.x * 100}%`;
      cropWindow.style.top = `${visibleCrop.y * 100}%`;
      cropWindow.style.width = `${visibleCrop.width * 100}%`;
      cropWindow.style.height = `${visibleCrop.height * 100}%`;
    }
  }
  const outputToggle = [...elements.photoOverlay.children].find((child) => child.classList.contains('photo-box-output-toggle') && child._image === selectedImage);
  for (const button of elements.photoOverlay.querySelectorAll('.photo-box-output-toggle')) {
    const selected = button === outputToggle;
    button.hidden = !selected;
    if (selected) button.id = 'photoBoxOutputToggle';
    else button.removeAttribute('id');
    if (selected) {
      const image = button._image;
      const excluded = Boolean(image.excluded);
      button.textContent = excluded ? '+' : '−';
      button.setAttribute('aria-label', `${excluded ? 'Restore' : 'Exclude'} ${image.name?.split('/').pop() || 'picture'} ${excluded ? 'to' : 'from'} output`);
      button.setAttribute('aria-pressed', String(excluded));
      button.title = excluded ? 'Restore picture to output' : 'Exclude picture from output';
    }
  }
  syncPhotoEditor();
}

function syncPhotoEditor() {
  const enabled = Boolean(selectedImage && plan?.pages[currentPage]?.placements.some(({ image }) => image === selectedImage));
  const edit = editFor(selectedImage);
  const scale = clamp(Number(edit.scale) || 1, 0.1, 8);
  const degrees = Number(edit.degrees) || 0;
  elements.photoEditor.setAttribute('aria-disabled', String(!selectedImage));
  elements.photoSelection.textContent = selectedImage
    ? `${selectedImage.name?.split('/').pop() || 'Picture selected'}${enabled ? '' : ' · another page'}`
    : 'Choose a picture on the page';
  [elements.photoScale, elements.photoRotation, elements.photoRotationSlider, elements.photoMoveMode, elements.photoCropMode,
    elements.decreasePhotoSize, elements.increasePhotoSize, elements.decreasePhotoTurn, elements.increasePhotoTurn,
    elements.resetPhotoEdit, elements.resetPhotoMove, elements.resetPhotoSize, elements.resetPhotoTurn].forEach((control) => { control.disabled = !enabled; });
  elements.togglePhotoOutput.disabled = !selectedImage;
  elements.togglePhotoOutput.textContent = selectedImage?.excluded ? 'Restore to output' : 'Exclude from output';
  elements.togglePhotoOutput.setAttribute('aria-pressed', String(Boolean(selectedImage?.excluded)));
  elements.photoScale.value = String(scale);
  elements.photoScaleValue.textContent = `${Math.round(scale * 100)}%`;
  elements.photoRotation.value = String(degrees);
  elements.photoRotationSlider.value = String(clamp(degrees, -180, 180));
  elements.photoMoveMode.classList.toggle('is-active', editorMode === 'move');
  elements.photoCropMode.classList.toggle('is-active', editorMode === 'crop');
  elements.photoMoveMode.setAttribute('aria-pressed', String(editorMode === 'move'));
  elements.photoCropMode.setAttribute('aria-pressed', String(editorMode === 'crop'));
}

function paintEditedPreview() {
  if (!plan || !plan.pages[currentPage]) return;
  // The planner derives the rendered paint geometry from image.edit, so rebuild
  // the plan before drawing. Overlay children are retained when slot geometry is stable.
  refreshPlan();
}

function updateSelectedEdit(patch) {
  if (!selectedImage) return;
  const previous = editFor(selectedImage);
  selectedImage.edit = { ...previous, ...patch };
  paintEditedPreview();
}

function bindAdjustmentSteps({ slider, decrease, increase, key, initial, step, min, max }) {
  function nudge(direction) {
    if (slider.disabled || !selectedImage) return false;
    const current = editFor(selectedImage)[key] ?? initial;
    const next = clamp(Number((current + direction * step).toFixed(3)), min, max);
    if (next === current) return false;
    updateSelectedEdit({ [key]: next });
    return true;
  }

  decrease.addEventListener('click', () => nudge(-1));
  increase.addEventListener('click', () => nudge(1));
  slider.addEventListener('wheel', (event) => {
    if (event.ctrlKey || event.metaKey || Math.abs(event.deltaY) <= Math.abs(event.deltaX)) return;
    if (nudge(event.deltaY < 0 ? 1 : -1)) event.preventDefault();
  }, { passive: false });
}

function setEditorMode(mode) {
  editorMode = mode;
  elements.photoOverlay.classList.toggle('crop-mode', mode === 'crop');
  renderCurrentPage();
}

function pagePoint(event, bounds, pageWidth, pageHeight) {
  return {
    x: (event.clientX - bounds.left) / bounds.width * pageWidth,
    y: (event.clientY - bounds.top) / bounds.height * pageHeight,
  };
}

function cropFromGesture(gesture, point) {
  const left = clamp(Math.min(gesture.start.x, point.x), gesture.frame.x, gesture.frame.x + gesture.frame.width);
  const top = clamp(Math.min(gesture.start.y, point.y), gesture.frame.y, gesture.frame.y + gesture.frame.height);
  const right = clamp(Math.max(gesture.start.x, point.x), gesture.frame.x, gesture.frame.x + gesture.frame.width);
  const bottom = clamp(Math.max(gesture.start.y, point.y), gesture.frame.y, gesture.frame.y + gesture.frame.height);
  const width = Math.max(0.02, right - left);
  const height = Math.max(0.02, bottom - top);
  const x = clamp(left - gesture.frame.x, 0, gesture.frame.width - width);
  const y = clamp(top - gesture.frame.y, 0, gesture.frame.height - height);
  return { x: x / gesture.frame.width, y: y / gesture.frame.height, width: Math.min(width, gesture.frame.width) / gesture.frame.width, height: Math.min(height, gesture.frame.height) / gesture.frame.height };
}

function updatePhotoGesture(gesture, event) {
  const rawPoint = pagePoint(event, gesture.bounds, gesture.pageWidth, gesture.pageHeight);
  const point = { x: clamp(rawPoint.x, gesture.frame.x, gesture.frame.x + gesture.frame.width), y: clamp(rawPoint.y, gesture.frame.y, gesture.frame.y + gesture.frame.height) };
  if (gesture.mode === 'crop') {
    const widthPx = Math.abs(point.x - gesture.start.x) / gesture.pageWidth * gesture.bounds.width;
    const heightPx = Math.abs(point.y - gesture.start.y) / gesture.pageHeight * gesture.bounds.height;
    gesture.cropValid = widthPx >= 5 && heightPx >= 5;
    if (!gesture.started && gesture.cropValid) gesture.started = true;
    if (gesture.started) {
      gesture.draftCrop = gesture.cropValid ? cropFromGesture(gesture, point) : null;
      updatePhotoOverlay();
    }
  } else {
    const distancePx = Math.hypot(
      (point.x - gesture.start.x) / gesture.pageWidth * gesture.bounds.width,
      (point.y - gesture.start.y) / gesture.pageHeight * gesture.bounds.height,
    );
    if (!gesture.started && distancePx >= 2) gesture.started = true;
    if (!gesture.started) return;
    updateSelectedEdit({
      offsetX: clamp(gesture.initialOffsetX + (point.x - gesture.start.x) / gesture.frame.width / gesture.zoom, -1, 1),
      offsetY: clamp(gesture.initialOffsetY + (point.y - gesture.start.y) / gesture.frame.height / gesture.zoom, -1, 1),
    });
  }
}

function refreshPlan() {
  updatePhotoDetailsAvailability();
  try {
    const planned = planOutput(images, readSettings());
    outputPlan = planned.output;
    plan = planned.preview;
    updateOmittedCaptionsNote();
    if (currentPage >= plan.pages.length) currentPage = Math.max(0, plan.pages.length - 1);
    const presetName = pagePresets[elements.pagePreset.value]?.name ?? 'CUSTOM';
    elements.pageDimensions.textContent = `${presetName} · ${plan.pageWidth} × ${plan.pageHeight} mm`;
    elements.pageCanvas.parentElement.style.aspectRatio = `${plan.pageWidth} / ${plan.pageHeight}`;
    const previewError = renderCurrentPage();
    const printableCount = images.filter((image) => !image.excluded).length;
    const excludedCount = images.length - printableCount;
    if (!previewError && printableCount) showStatus(`${printableCount} picture${printableCount === 1 ? '' : 's'} arranged across ${outputPlan.pages.length} printable page${outputPlan.pages.length === 1 ? '' : 's'}${excludedCount ? ` · ${excludedCount} excluded for review` : ''}.`, 'success');
    else if (!images.length || !previewError) showStatus('');
    return previewError;
  } catch (error) {
    plan = null;
    outputPlan = null;
    updateOmittedCaptionsNote();
    renderCurrentPage();
    showStatus(error.message || 'Check your page and picture sizes.', 'error');
  }
}

function setPreset(value) {
  const preset = pagePresets[value];
  if (preset) {
    elements.pageWidth.value = String(preset.width);
    elements.pageHeight.value = String(preset.height);
  }
  refreshPlan();
}

function syncPresetFromDimensions() {
  const w = Number(elements.pageWidth.value);
  const h = Number(elements.pageHeight.value);
  const match = Object.entries(pagePresets).find(([, { width, height }]) =>
    (w === width && h === height) || (w === height && h === width));
  elements.pagePreset.value = match?.[0] ?? 'custom';
}

function setPicturePreset(value) {
  if (value !== 'custom') {
    const [width, height] = value.split('x');
    elements.pictureWidth.value = width;
    elements.pictureHeight.value = height;
  }
  refreshPlan();
}

function syncPicturePresetFromDimensions() {
  const value = `${Number(elements.pictureWidth.value)}x${Number(elements.pictureHeight.value)}`;
  elements.picturePreset.value = picturePresets.includes(value) ? value : 'custom';
}

function fitPicture(keepText) {
  try {
    const dimensions = fitPictureToPage(readSettings(), { keepText });
    elements.pictureWidth.value = String(dimensions.pictureWidth);
    elements.pictureHeight.value = String(dimensions.pictureHeight);
    if (!keepText) {
      elements.collectionText.value = '';
      elements.showPhotoDetails.checked = false;
    }
    syncPicturePresetFromDimensions();
    const planError = refreshPlan();
    if (planError === '') {
      showStatus(keepText
        ? 'Picture box fitted to the printable area. Your collection text and picture details are unchanged; photos keep their proportions.'
        : 'Picture box fitted to the printable area. Collection text cleared and picture details turned off; photos keep their proportions.', 'success');
    }
  } catch (error) {
    showStatus(error.message || 'The picture box could not be fitted to this page.', 'error');
  }
}

async function decodeFile(file) {
  const source = URL.createObjectURL(file);
  const image = new Image();
  image.decoding = 'async';
  image.src = source;
  try {
    await image.decode();
    const width = image.naturalWidth;
    const height = image.naturalHeight;
    URL.revokeObjectURL(source);
    let details;
    try {
      details = await readPhotoDetails(file);
    } catch {
      details = { title: '', date: '', time: '', fromExif: false };
    }
    return {
      source: image,
      width,
      height,
      name: file.webkitRelativePath || file.name,
      details: {
        title: details?.title || file.name,
        date: details?.date || '',
        time: details?.time || '',
        fromExif: Boolean(details?.fromExif),
      },
    };
  } catch (error) {
    URL.revokeObjectURL(source);
    throw new Error(`${file.name} could not be opened as an image.`);
  }
}

async function loadFiles(fileList) {
  const sequence = ++loadSequence;
  const isImageFile = (file) => file.type.startsWith('image/') || /\.(?:avif|bmp|gif|jpe?g|png|tiff?|webp)$/i.test(file.name);
  const selected = [...fileList].filter(isImageFile)
    .sort((left, right) => (left.webkitRelativePath || left.name).localeCompare(right.webkitRelativePath || right.name, undefined, { numeric: true, sensitivity: 'base' }));
  if (!selected.length) {
    showStatus('No picture files found. Try JPG, PNG or WebP images.', 'error');
    return;
  }
  showStatus(`Opening ${selected.length} picture${selected.length === 1 ? '' : 's'}…`);
  const results = await Promise.allSettled(selected.map(decodeFile));
  if (sequence !== loadSequence) return;
  const decoded = results.filter((result) => result.status === 'fulfilled').map((result) => result.value);
  const failed = results.filter((result) => result.status === 'rejected');
  images = decoded;
  selectedImage = null;
  currentPage = 0;
  elements.uploadSummary.hidden = !images.length;
  elements.imageCount.textContent = String(images.length);
  elements.imageNames.textContent = images.length === 1 ? images[0].name.split('/').pop() : `${images[0]?.name.split('/').pop() || ''}${images.length > 1 ? ` + ${images.length - 1} more` : ''}`;
  const previewError = refreshPlan();
  if (previewError) {
    elements.fileInput.value = '';
    elements.folderInput.value = '';
    return;
  }
  if (failed.length) showStatus(`${decoded.length} opened; ${failed.length} file${failed.length === 1 ? '' : 's'} could not be read.`, 'error');
  if (!decoded.length) showStatus('Those files could not be opened. Please choose image files and try again.', 'error');
  elements.fileInput.value = '';
  elements.folderInput.value = '';
}

function clearImages() {
  ++loadSequence;
  images = [];
  selectedImage = null;
  currentPage = 0;
  elements.uploadSummary.hidden = true;
  elements.fileInput.value = '';
  elements.folderInput.value = '';
  refreshPlan();
}

function pageIndexForImage(targetPlan, image) {
  return targetPlan?.pages.findIndex((page) => page.placements.some((placement) => placement.image === image)) ?? -1;
}

function toggleSelectedPhotoOutput() {
  if (!selectedImage) return;
  const image = selectedImage;
  const wasExcluded = Boolean(image.excluded);
  const oldPage = currentPage;
  const oldExcludedStart = plan?.pages.findIndex((page) => page.excluded) ?? -1;
  const oldExcludedOffset = oldExcludedStart >= 0 && oldPage >= oldExcludedStart ? oldPage - oldExcludedStart : 0;
  image.excluded = !wasExcluded;
  refreshPlan();

  const remainingExcludedPages = excludedPageIndexes();
  if (!wasExcluded) {
    // Keep working through printable pages; the excluded review pages remain one jump away.
    currentPage = outputPlan?.pages.length
      ? clamp(oldPage, 0, outputPlan.pages.length - 1)
      : remainingExcludedPages[0] ?? 0;
  } else if (remainingExcludedPages.length) {
    // Stay in the review section while there are still pictures to restore.
    const offset = clamp(oldExcludedOffset, 0, remainingExcludedPages.length - 1);
    currentPage = remainingExcludedPages[offset];
  } else {
    // The last restored picture returns to its printable position.
    currentPage = Math.max(0, pageIndexForImage(plan, image));
  }
  renderCurrentPage();
}

elements.pagePreset.addEventListener('change', () => setPreset(elements.pagePreset.value));
elements.swapPageSize.addEventListener('click', () => {
  const { pageWidth, pageHeight } = elements;
  [pageWidth.value, pageHeight.value] = [pageHeight.value, pageWidth.value];
  syncPresetFromDimensions();
  refreshPlan();
});
elements.picturePreset.addEventListener('change', () => setPicturePreset(elements.picturePreset.value));
elements.fitKeepText.addEventListener('click', () => fitPicture(true));
elements.fitRemoveText.addEventListener('click', () => fitPicture(false));
[elements.pageWidth, elements.pageHeight].forEach((input) => input.addEventListener('input', () => {
  syncPresetFromDimensions();
  refreshPlan();
}));
[elements.pictureWidth, elements.pictureHeight].forEach((input) => input.addEventListener('input', () => {
  syncPicturePresetFromDimensions();
  refreshPlan();
}));
[elements.margin, elements.padding, elements.gap].forEach((input) => input.addEventListener('input', refreshPlan));
elements.collectionText.addEventListener('input', refreshPlan);
[elements.guides, elements.autoRotate, elements.showPhotoDetails].forEach((input) => input.addEventListener('change', refreshPlan));
elements.fileInput.addEventListener('change', (event) => loadFiles(event.target.files));
elements.folderInput.addEventListener('change', (event) => loadFiles(event.target.files));
elements.clearImages.addEventListener('click', clearImages);
elements.prevPage.addEventListener('click', () => { if (currentPage > 0) { currentPage -= 1; renderCurrentPage(); } });
elements.nextPage.addEventListener('click', () => { if (plan && currentPage < plan.pages.length - 1) { currentPage += 1; renderCurrentPage(); } });
elements.jumpToExcluded.addEventListener('click', () => {
  const firstExcluded = excludedPageIndexes()[0];
  if (firstExcluded !== undefined) {
    currentPage = firstExcluded;
    renderCurrentPage();
  }
});
elements.togglePhotoOutput.addEventListener('click', toggleSelectedPhotoOutput);
window.addEventListener('resize', fitPaperToStage);

elements.photoOverlay.addEventListener('pointerdown', (event) => {
  if (event.button !== 0) return;
  if (event.target.closest('.photo-box-output-toggle')) return;
  const hitArea = event.target.closest('.photo-hit-area');
  if (!hitArea || !plan) return;
  event.preventDefault();
  const changedSelection = selectedImage !== hitArea._image;
  selectedImage = hitArea._image;
  const bounds = elements.photoOverlay.getBoundingClientRect();
  const frame = { ...hitArea._frame };
  const placement = plan.pages[currentPage]?.placements.find(({ image }) => image === selectedImage);
  const rawPoint = pagePoint(event, bounds, plan.pageWidth, plan.pageHeight);
  const point = { x: clamp(rawPoint.x, frame.x, frame.x + frame.width), y: clamp(rawPoint.y, frame.y, frame.y + frame.height) };
  activeGesture = {
    pointerId: event.pointerId,
    image: selectedImage,
    mode: editorMode,
    bounds: { left: bounds.left, top: bounds.top, width: bounds.width, height: bounds.height },
    pageWidth: plan.pageWidth,
    pageHeight: plan.pageHeight,
    frame,
    zoom: Math.max(0.01, Number(placement?.paint?.zoom) || 1),
    start: point,
    started: false,
    initialOffsetX: Number(editFor(selectedImage).offsetX) || 0,
    initialOffsetY: Number(editFor(selectedImage).offsetY) || 0,
  };
  elements.photoOverlay.setPointerCapture(event.pointerId);
  if (changedSelection) renderCurrentPage();
  else updatePhotoOverlay();
});

elements.photoOverlay.addEventListener('pointermove', (event) => {
  const gesture = activeGesture;
  if (!gesture || gesture.pointerId !== event.pointerId) return;
  updatePhotoGesture(gesture, event);
});

function finishPhotoGesture(event, cancelled = false) {
  if (!activeGesture || activeGesture.pointerId !== event.pointerId) return;
  const gesture = activeGesture;
  if (!cancelled) updatePhotoGesture(gesture, event);
  activeGesture = null;
  if (elements.photoOverlay.hasPointerCapture(event.pointerId)) elements.photoOverlay.releasePointerCapture(event.pointerId);
  if (gesture.mode === 'crop') {
    if (!cancelled && gesture.started && gesture.cropValid && gesture.draftCrop) {
      selectedImage = gesture.image;
      updateSelectedEdit({ crop: gesture.draftCrop });
      setEditorMode('move');
    } else {
      updatePhotoOverlay();
    }
  }
}
elements.photoOverlay.addEventListener('pointerup', (event) => finishPhotoGesture(event));
elements.photoOverlay.addEventListener('pointercancel', (event) => finishPhotoGesture(event, true));
elements.photoOverlay.addEventListener('lostpointercapture', (event) => {
  if (activeGesture?.pointerId === event.pointerId) finishPhotoGesture(event, true);
});
elements.photoOverlay.addEventListener('click', (event) => {
  if (event.target.closest('.photo-box-output-toggle')) return;
  const hitArea = event.target.closest('.photo-hit-area');
  if (!hitArea || hitArea._image === selectedImage) return;
  selectedImage = hitArea._image;
  renderCurrentPage();
});
elements.photoOverlay.addEventListener('click', (event) => {
  const toggle = event.target.closest('.photo-box-output-toggle');
  if (!toggle) return;
  event.preventDefault();
  event.stopPropagation();
  selectedImage = toggle._image;
  toggleSelectedPhotoOutput();
});
elements.photoMoveMode.addEventListener('click', () => setEditorMode('move'));
elements.photoCropMode.addEventListener('click', () => setEditorMode('crop'));
elements.photoScale.addEventListener('input', () => {
  const scale = clamp(Number(elements.photoScale.value), 0.1, 8);
  elements.photoScaleValue.textContent = `${Math.round(scale * 100)}%`;
  updateSelectedEdit({ scale });
});
elements.photoRotation.addEventListener('change', () => {
  const parsedDegrees = Number(elements.photoRotation.value);
  if (!Number.isFinite(parsedDegrees)) {
    syncPhotoEditor();
    return;
  }
  const degrees = clamp(parsedDegrees, -3600, 3600);
  elements.photoRotationSlider.value = String(clamp(degrees, -180, 180));
  updateSelectedEdit({ degrees });
});
elements.photoRotationSlider.addEventListener('input', () => {
  const degrees = Number(elements.photoRotationSlider.value);
  elements.photoRotation.value = String(degrees);
  updateSelectedEdit({ degrees });
});
bindAdjustmentSteps({ slider: elements.photoScale, decrease: elements.decreasePhotoSize, increase: elements.increasePhotoSize,
  key: 'scale', initial: 1, step: 0.01, min: 0.1, max: 8 });
bindAdjustmentSteps({ slider: elements.photoRotationSlider, decrease: elements.decreasePhotoTurn, increase: elements.increasePhotoTurn,
  key: 'degrees', initial: 0, step: 1, min: -3600, max: 3600 });
elements.resetPhotoEdit.addEventListener('click', () => {
  if (!selectedImage) return;
  delete selectedImage.edit;
  paintEditedPreview();
});
elements.resetPhotoMove.addEventListener('click', () => updateSelectedEdit({ offsetX: 0, offsetY: 0 }));
elements.resetPhotoSize.addEventListener('click', () => updateSelectedEdit({ scale: 1 }));
elements.resetPhotoTurn.addEventListener('click', () => updateSelectedEdit({ degrees: 0 }));

elements.uploadZone.addEventListener('dragover', (event) => {
  event.preventDefault();
  elements.uploadZone.classList.add('is-over');
});
elements.uploadZone.addEventListener('dragleave', (event) => {
  if (!elements.uploadZone.contains(event.relatedTarget)) elements.uploadZone.classList.remove('is-over');
});
elements.uploadZone.addEventListener('drop', (event) => {
  event.preventDefault();
  elements.uploadZone.classList.remove('is-over');
  loadFiles(event.dataTransfer.files);
});

async function exportGrid(format) {
  if (!outputPlan?.pages.length || isExporting) return;
  isExporting = true;
  elements.progressWrap.hidden = false;
  elements.progressBar.style.width = '0%';
  elements.progressLabel.textContent = 'Preparing your pages…';
  renderCurrentPage();
  const isJpg = format === 'jpg';
  showStatus(isJpg ? 'Making your JPG pages…' : 'Making your print-ready PDF…');
  try {
    const exporter = isJpg ? exportJpgs : exportPdf;
    const blob = await exporter(outputPlan, {
      dpi: 300,
      onProgress(completed, total) {
        const percent = total ? Math.round((completed / total) * 100) : 0;
        elements.progressBar.style.width = `${percent}%`;
        elements.progressLabel.textContent = `Building page ${completed} of ${total} · ${percent}%`;
      },
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = isJpg ? 'sheetform-jpg-pages.zip' : 'sheetform-grid.pdf';
    document.body.append(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    elements.progressLabel.textContent = isJpg ? 'Your JPG pages are ready.' : 'Your PDF is ready.';
    showStatus(isJpg ? 'JPG pages downloaded as a ZIP. Happy printing!' : 'PDF downloaded. Happy printing!', 'success');
  } catch (error) {
    elements.progressWrap.hidden = true;
    showStatus(error.message || `The ${isJpg ? 'JPG pages' : 'PDF'} could not be created. Please try again.`, 'error');
  } finally {
    isExporting = false;
    renderCurrentPage();
  }
}

elements.exportButton.addEventListener('click', () => exportGrid('pdf'));
elements.exportJpgButton.addEventListener('click', () => exportGrid('jpg'));

refreshPlan();
