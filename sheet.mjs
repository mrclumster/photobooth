export const sheetWidth = 1200;
export const sheetHeight = 1800;
export const stripWidth = 450;
export const stripStart = (sheetWidth - 2 * stripWidth) / 2;

function stripSlots(count, top, width, height, step) {
  return [0, 1].flatMap(side => Array.from({ length: count }, (_, index) => [
    index, stripStart + side * stripWidth + (stripWidth - width) / 2, top + index * step, width, height,
  ]));
}

export const layouts = [
  { name: 'Classic Strip', count: 3, strips: true, description: 'Two matching cut strips', slots: stripSlots(3, 67, 346, 495, 526) },
  { name: 'Four-Shot Strip', count: 4, strips: true, description: 'Two strips, four poses each', slots: stripSlots(4, 58, 338, 390, 409) },
  { name: 'Photo Grid', count: 4, description: 'Four photos, side by side', slots: [
    [0, 60, 60, 525, 800], [1, 615, 60, 525, 800],
    [2, 60, 890, 525, 800], [3, 615, 890, 525, 800],
  ] },
  { name: 'Photo Duo', count: 2, description: 'Two big moments', slots: [
    [0, 60, 60, 1080, 800], [1, 60, 890, 1080, 800],
  ] },
];

export const filters = { original: 'Original', mono: 'Black & White', warm: 'Warm' };
export const frames = [
  { id: 'lace', name: 'Cocoa Lace', description: 'Ivory lace on espresso', paper: '#422a24', ink: '#fbecdc' },
  { id: 'cherry', name: 'Cherry Kiss', description: 'Cherry-red stamps on blush', paper: '#fbd6d6', ink: '#991e3c' },
  { id: 'midnight', name: 'Midnight Flash', description: 'Silver stars on ink blue', paper: '#20253d', ink: '#e5e6ff' },
  { id: 'classic', name: 'Clean Cream', description: 'Ivory with a film-red imprint', paper: '#faf3e8', ink: '#752b24' },
];

export function savePhoto(photos, index, photo) {
  const updated = photos.slice();
  updated[index] = photo;
  return updated;
}

export function fitCrop(width, height, targetWidth, targetHeight) {
  const cropWidth = Math.min(width, height * targetWidth / targetHeight);
  const cropHeight = Math.min(height, width * targetHeight / targetWidth);
  return [(width - cropWidth) / 2, (height - cropHeight) / 2, cropWidth, cropHeight];
}

export function tint(pixels, filter) {
  for (let i = 0; i < pixels.length; i += 4) {
    if (filter === 'mono') {
      const luminance = 0.2126 * pixels[i] + 0.7152 * pixels[i + 1] + 0.0722 * pixels[i + 2];
      pixels[i] = pixels[i + 1] = pixels[i + 2] = luminance;
    } else if (filter === 'warm') {
      pixels[i] = pixels[i] * 1.06 + 10;
      pixels[i + 1] = pixels[i + 1] * 1.02 + 3;
      pixels[i + 2] *= 0.87;
    }
  }
}

export function drawPhoto(context, { source, filter }, x, y, width, height) {
  const crop = fitCrop(source.width, source.height, width, height);
  context.drawImage(source, ...crop, x, y, width, height);
  if (filter !== 'original') {
    const { a, d } = context.getTransform();
    const area = context.getImageData(x * a, y * d, width * a, height * d);
    tint(area.data, filter);
    context.putImageData(area, x * a, y * d);
  }
}

function decorate(context, frame, x, width) {
  context.fillStyle = frame.paper;
  context.fillRect(x + 15, 15, width - 30, sheetHeight - 30);
  context.strokeStyle = frame.ink;
  context.fillStyle = frame.ink;
  context.lineWidth = 1.5;
  context.strokeRect(x + 23, 23, width - 46, sheetHeight - 46);
  if (frame.id === 'lace') {
    context.lineWidth = 2;
    for (const edge of [x + 35, x + width - 35]) {
      for (let y = 39; y < 1771; y += 22) {
        context.beginPath();
        context.ellipse(edge, y, 7, 11, Math.PI / 4, 0, Math.PI * 2);
        context.moveTo(edge + 8, y - 8);
        context.ellipse(edge, y, 11, 5, -Math.PI / 4, 0, Math.PI * 2);
        context.stroke();
        context.fillRect(edge - 2, y - 2, 4, 4);
      }
    }
  }
  if (frame.id === 'cherry' || frame.id === 'midnight') {
    const symbol = frame.id === 'cherry' ? '♥' : '✦';
    context.font = '25px Georgia, serif';
    context.textAlign = 'center';
    for (const edge of [x + 33, x + width - 33]) {
      for (let y = 48; y < 1770; y += 58) context.fillText(symbol, edge, y);
    }
  }
}

export function paintSheet(canvas, layout, photos, frame = frames.at(-1), scale = 1) {
  canvas.width = sheetWidth * scale;
  canvas.height = sheetHeight * scale;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  context.scale(scale, scale);
  context.fillStyle = '#fff';
  context.fillRect(0, 0, sheetWidth, sheetHeight);
  for (const x of layout.strips ? [stripStart, stripStart + stripWidth] : [0]) {
    decorate(context, frame, x, layout.strips ? stripWidth : sheetWidth);
  }
  for (const [index, x, y, width, height] of layout.slots) {
    context.fillStyle = '#fff';
    context.fillRect(x - 6, y - 6, width + 12, height + 12);
    drawPhoto(context, photos[index], x, y, width, height);
  }
  if (layout.strips) {
    context.lineWidth = 2;
    context.strokeStyle = '#a9a09d';
    context.setLineDash([12, 12]);
    context.beginPath();
    for (const x of [stripStart, stripStart + stripWidth, stripStart + 2 * stripWidth]) {
      context.moveTo(x, 20);
      context.lineTo(x, sheetHeight - 20);
    }
    context.stroke();
  }
  context.fillStyle = frame.ink;
  context.font = 'bold 24px system-ui';
  context.textAlign = 'center';
  for (const x of layout.strips ? [stripStart + stripWidth / 2, stripStart + 1.5 * stripWidth] : [sheetWidth / 2]) {
    context.fillText('AFTERFLASH', x, 1749);
  }
}
