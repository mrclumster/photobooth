import { layouts, frames, filters, drawPhoto, paintSheet, savePhoto, sheetWidth, sheetHeight, stripStart, stripWidth } from './sheet.mjs';

const app = document.querySelector('#app');
const printSheet = document.querySelector('#print-sheet');
const sampleImage = new Image();
sampleImage.src = 'sample.png';
const samples = sampleImage.decode().then(() => Array.from({ length: 4 }, (_, index) => {
  const canvas = document.createElement('canvas');
  canvas.width = sampleImage.naturalWidth / 2;
  canvas.height = sampleImage.naturalHeight / 2;
  canvas.getContext('2d').drawImage(sampleImage, index % 2 * canvas.width,
    Math.floor(index / 2) * canvas.height, canvas.width, canvas.height, 0, 0, canvas.width, canvas.height);
  return canvas;
}));

let layout;
let frame;
let photos = [];
let index = 0;
let draft;
let filter = 'original';
let editing = false;
let reviewMode = 'confirm';
let demo = false;
let stream;
let timer;
let cameraRequest = 0;
let demoShot = 0;
let showSheet = false;
let photoUrl;

function screen(markup) {
  if (photoUrl) {
    URL.revokeObjectURL(photoUrl);
    photoUrl = undefined;
  }
  app.innerHTML = markup;
  window.scrollTo(0, 0);
  app.querySelector('h1')?.focus({ preventScroll: true });
}

function button(action, label, style = 'primary') {
  return `<button type="button" class="button ${style}" data-action="${action}">${label}</button>`;
}

function stopCamera() {
  cameraRequest += 1;
  window.clearTimeout(timer);
  stream?.getTracks().forEach(track => track.stop());
  stream = undefined;
}

function home() {
  stopCamera();
  photos = [];
  draft = undefined;
  editing = demo = false;
  reviewMode = 'confirm';
  demoShot = 0;
  layout = undefined;
  frame = undefined;
  showSheet = false;
  printSheet.replaceChildren();
  screen(`<section class="hero">
    <div class="hero-copy"><h1 tabindex="-1">Good times.<br><em>On film.</em></h1>
    <p>Pick a layout, strike a pose, and leave with a little piece of the moment.</p>
    <div class="actions">${button('start', 'Start')} ${button('demo', 'Try with sample photos', 'text')}</div></div>
    <div class="hero-art" aria-hidden="true"><div class="back-print"><i></i><i></i><i></i></div>
    <div class="front-print"><div class="hero-photo"></div><span>AFTERFLASH <b>✦</b></span></div><span class="big-spark">✦</span></div>
  </section>`);
}

function defaultFrame() {
  return layout === layouts[1] ? frames[0] : frames.at(-1);
}

function choose() {
  layout ??= layouts[0];
  frame ??= defaultFrame();
  screen(`<section class="workspace picker layout-picker">
    ${button('home', 'Back', 'back')}
    <h1 tabindex="-1">Pick your <em>layout.</em></h1>
    <div class="choice-list" aria-label="Photo layouts">${layouts.map((item, i) => `<button class="choice layout-choice" data-action="layout" data-index="${i}" aria-label="${item.name}, ${item.count} photos" aria-pressed="${layout === item}">
      <span class="layout-icon schematic-${i}" aria-hidden="true">${'<i></i>'.repeat(item.count)}</span>
      <strong>${item.name}</strong></button>`).join('')}</div>
    <div class="actions">${button('frames', 'Choose frame')}</div>
  </section>`);
}

function chooseFrame() {
  screen(`<section class="workspace picker">
    ${button('layouts', 'Back to layouts', 'back')}
    <h1 tabindex="-1">Pick a <em>frame.</em></h1>
    <div class="picker-body"><div class="picker-options">
      <div class="choice-list" aria-label="Print frames">${frames.map((item, i) => `<button class="choice" data-action="frame" data-index="${i}">
        <span class="frame-swatch" style="--swatch:${item.paper};--swatch-ink:${item.ink}" aria-hidden="true"></span>
        <span><strong>${item.name}</strong><small>${item.description}</small></span></button>`).join('')}</div>
      <div class="picker-next"><p class="picker-caption" id="preview-detail"></p>${button('begin', 'Start photos')}</div>
    </div>${pickerPreview()}</div>
  </section>`);
  refreshPicker();
}

function pickerPreview() {
  return `<figure class="picker-preview"><div class="preview-stage"><canvas id="picker-print" role="img"></canvas></div>
    <figcaption><span id="preview-caption"></span>${button('toggle-preview', '', 'text')}</figcaption></figure>`;
}

async function refreshPicker() {
  const preview = app.querySelector('#picker-print');
  const toggle = app.querySelector('[data-action="toggle-preview"]');
  for (const control of app.querySelectorAll('.choice')) {
    control.setAttribute('aria-pressed', String(frame === frames[Number(control.dataset.index)]));
  }
  const single = layout.strips && !showSheet;
  const label = single ? 'One cut strip · 1½ × 6 in' : 'Full print sheet · 4 × 6 in';
  toggle.hidden = !layout.strips;
  toggle.textContent = single ? 'View full sheet' : 'View one strip';
  app.querySelector('#preview-caption').textContent = label;
  app.querySelector('#preview-detail').textContent = layout.strips
    ? 'Two matching 1½ × 6-inch strips per sheet.'
    : `${layout.description}. One 4 × 6-inch sheet.`;
  preview.setAttribute('aria-label', `${layout.name}, ${frame.name}, ${label}`);
  const images = await samples;
  if (!preview.isConnected || app.querySelector('#picker-print') !== preview ||
      single !== (layout.strips && !showSheet)) return;
  const sheet = document.createElement('canvas');
  const scale = 0.6;
  paintSheet(sheet, layout, images.map(source => ({ source, filter: 'original' })), frame, scale);
  preview.classList.toggle('single-strip', single);
  preview.width = single ? stripWidth * scale : sheet.width;
  preview.height = sheet.height;
  preview.getContext('2d').drawImage(sheet, single ? stripStart * scale : 0, 0, preview.width, preview.height,
    0, 0, preview.width, preview.height);
}

function progress() {
  return `<div class="progress" aria-label="Photo ${index + 1} of ${layout.count}">${Array.from({ length: layout.count }, (_, i) =>
    `<span class="${i === index ? 'current' : photos[i] ? 'done' : ''}"></span>`).join('')}</div>`;
}

async function camera() {
  stopCamera();
  const request = cameraRequest;
  const [, , , width, height] = layout.slots.find(([slot]) => slot === index);
  screen(`<section class="workspace shot">
    ${button(editing ? 'review' : 'home', editing ? 'Back to sheet' : 'Start over', 'back')}
    <h1 tabindex="-1">Photo <em>${index + 1} of ${layout.count}</em></h1>${progress()}
    <div class="viewfinder" style="--photo-ratio:${width}/${height}">
      <video autoplay muted playsinline ${demo ? 'hidden' : ''}></video><canvas class="demo-live" ${demo ? '' : 'hidden'}></canvas>
      <span class="view-corner"></span><span class="countdown" role="status"></span>
    </div>
    <p class="camera-status" role="status">${demo ? 'Sample mode' : 'Opening camera…'}</p>
    <div class="actions camera-recovery" hidden>${button('retry', 'Try camera again')} ${button('switch-demo', 'Use sample photos', 'secondary')}</div>
  </section>`);
  const status = app.querySelector('.camera-status');
  const video = app.querySelector('video');
  try {
    if (demo) {
      const sources = await samples;
      if (request !== cameraRequest) return;
      const preview = app.querySelector('.demo-live');
      preview.width = width;
      preview.height = height;
      drawPhoto(preview.getContext('2d'), { source: sources[(index + demoShot) % 4], filter: 'original' }, 0, 0, width, height);
    } else {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error('secure-context');
      const incoming = await navigator.mediaDevices.getUserMedia({ audio: false, video: {
        facingMode: { ideal: 'user' }, width: { ideal: 1920 }, height: { ideal: 1440 },
      } });
      if (request !== cameraRequest) {
        incoming.getTracks().forEach(track => track.stop());
        return;
      }
      stream = incoming;
      video.srcObject = stream;
      await video.play();
      if (request !== cameraRequest) return;
      status.textContent = 'Hold that pose';
    }
    countdown();
  } catch (error) {
    if (request !== cameraRequest) return;
    stopCamera();
    status.textContent = error.message === 'secure-context'
      ? 'Open this booth over HTTPS to use your phone camera.'
      : 'Camera unavailable. Check your browser camera permission and try again.';
    app.querySelector('.camera-recovery').hidden = false;
  }
}

function countdown() {
  const clock = app.querySelector('.countdown');
  let remaining = 3;
  function tick() {
    if (!remaining) {
      capture();
      return;
    }
    clock.textContent = remaining;
    remaining -= 1;
    timer = window.setTimeout(tick, 1000);
  }
  tick();
}

function capture() {
  const video = app.querySelector('video');
  const source = app.querySelector('.demo-live');
  draft = document.createElement('canvas');
  if (demo) {
    draft.width = source.width;
    draft.height = source.height;
    draft.getContext('2d').drawImage(source, 0, 0);
    demoShot += 1;
  } else {
    if (!video.videoWidth || !video.videoHeight) {
      camera();
      return;
    }
    draft.width = video.videoWidth;
    draft.height = video.videoHeight;
    const context = draft.getContext('2d');
    context.translate(draft.width, 0);
    context.scale(-1, 1);
    context.drawImage(video, 0, 0);
  }
  stopCamera();
  filter = 'original';
  shotReview(false);
}

function shotReview(selecting) {
  const [, , , width, height] = layout.slots.find(([slot]) => slot === index);
  const title = selecting ? 'Pick a <em>look.</em>' : 'Keep this <em>one?</em>';
  screen(`<section class="workspace shot">
    ${button(editing ? 'review' : 'home', editing ? 'Back to sheet' : 'Start over', 'back')}
    <h1 tabindex="-1">${title}</h1>${progress()}
    <div class="viewfinder" style="--photo-ratio:${width}/${height}"><canvas id="shot-preview" width="${width}" height="${height}" aria-label="Preview of photo ${index + 1}"></canvas></div>
    ${selecting ? `<div class="filter-list" aria-label="Photo filters">${Object.entries(filters).map(([value, name]) =>
      `<button data-action="filter" data-filter="${value}" aria-pressed="${value === filter}"><canvas width="104" height="76" aria-hidden="true"></canvas>${name}</button>`).join('')}</div>` : ''}
    <div class="actions">
      ${button('retake', 'Retake', 'secondary')}
      ${button('save', selecting ? 'Save filter' : 'Keep photo')}
    </div>
  </section>`);
  updateFilter();
  for (const control of app.querySelectorAll('[data-filter]')) {
    const canvas = control.querySelector('canvas');
    drawPhoto(canvas.getContext('2d', { willReadFrequently: true }), { source: draft, filter: control.dataset.filter }, 0, 0, canvas.width, canvas.height);
  }
}

function updateFilter() {
  const preview = document.querySelector('#shot-preview');
  drawPhoto(preview.getContext('2d', { willReadFrequently: true }), { source: draft, filter }, 0, 0, preview.width, preview.height);
  for (const control of app.querySelectorAll('[data-filter]')) {
    control.setAttribute('aria-pressed', String(control.dataset.filter === filter));
  }
}

function review(mode = reviewMode) {
  stopCamera();
  reviewMode = mode;
  draft = undefined;
  editing = false;
  printSheet.replaceChildren();
  const title = { confirm: 'Check your <em>shots.</em>', style: 'Make it <em>yours.</em>', final: 'Fresh <em>prints.</em>' }[mode];
  const hint = {
    confirm: 'Tap any photo to retake it. Confirm the set when you’re happy.',
    style: 'Tap any photo to preview filters for that shot.',
    final: 'Tap any photo to change its filter or retake it.',
  }[mode];
  const actions = {
    confirm: button('style', 'Confirm photos'),
    style: button('final', 'See print preview'),
    final: `<a class="button secondary photo-download" id="download-sheet" download="afterflash-photo.png" aria-disabled="true">Preparing photo…</a> ${button('print', 'Print')}`,
  }[mode];
  screen(`<section class="workspace finished">
    <h1 tabindex="-1">${title}</h1>
    <p>${hint}</p>
    <div class="sheet-wrap"><canvas id="final-sheet" aria-label="Finished ${layout.name} print"></canvas>
      ${layout.slots.map(([i, x, y, w, h]) => `<button class="print-slot" data-action="edit" data-index="${i}"
        aria-label="${mode === 'confirm' ? 'Retake' : 'Edit'} photo ${i + 1}" style="left:${x / sheetWidth * 100}%;top:${y / sheetHeight * 100}%;width:${w / sheetWidth * 100}%;height:${h / sheetHeight * 100}%"></button>`).join('')}
    </div>
    <div class="actions">${actions}</div>
    ${mode === 'final' ? `<a class="button text photo-download" id="open-sheet" target="_blank" rel="noopener" hidden>Open photo</a> ${button('home', 'New session', 'text')}` : ''}
    <p class="print-help" role="status" hidden>If the print dialog doesn’t open, use your browser’s Share menu and choose Print. Select 4 × 6-inch paper.</p>
  </section>`);
  const canvas = document.querySelector('#final-sheet');
  paintSheet(canvas, layout, photos, frame);
  if (mode === 'final') {
    const image = new Image();
    image.src = canvas.toDataURL('image/png');
    printSheet.replaceChildren(image);
    const download = document.querySelector('#download-sheet');
    const open = document.querySelector('#open-sheet');
    canvas.toBlob(blob => {
      if (!download.isConnected) return;
      if (blob) {
        photoUrl = URL.createObjectURL(blob);
        open.href = photoUrl;
        open.hidden = false;
      }
      download.href = photoUrl ?? image.src;
      download.textContent = 'Download photo';
      download.removeAttribute('aria-disabled');
    }, 'image/png');
  }
}

app.addEventListener('click', event => {
  const control = event.target.closest('[data-action]');
  if (!control) return;
  switch (control.dataset.action) {
    case 'home': home(); break;
    case 'demo': demo = true; choose(); break;
    case 'start': demo = false; choose(); break;
    case 'layouts': choose(); break;
    case 'layout':
      if (layout !== layouts[Number(control.dataset.index)]) {
        layout = layouts[Number(control.dataset.index)];
        frame = defaultFrame();
        showSheet = false;
      }
      for (const choice of app.querySelectorAll('.layout-choice')) choice.setAttribute('aria-pressed', String(choice === control));
      break;
    case 'frames': chooseFrame(); break;
    case 'frame': frame = frames[Number(control.dataset.index)]; refreshPicker(); break;
    case 'toggle-preview': showSheet = !showSheet; refreshPicker(); break;
    case 'begin': index = 0; camera(); break;
    case 'retry': camera(); break;
    case 'switch-demo': demo = true; camera(); break;
    case 'retake': camera(); break;
    case 'filter': filter = control.dataset.filter; updateFilter(); break;
    case 'save':
      photos = savePhoto(photos, index, { source: draft, filter });
      if (editing || index === layout.count - 1) review();
      else { index += 1; camera(); }
      break;
    case 'review': review(); break;
    case 'style': review('style'); break;
    case 'final': review('final'); break;
    case 'edit':
      index = Number(control.dataset.index);
      editing = true;
      ({ source: draft, filter } = photos[index]);
      if (reviewMode === 'confirm') camera();
      else shotReview(true);
      break;
    case 'print':
      app.querySelector('.print-help').hidden = false;
      window.print();
      break;
  }
});

window.addEventListener('pagehide', home);
home();
