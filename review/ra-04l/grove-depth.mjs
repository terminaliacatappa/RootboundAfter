// Keep the foreground in focus over a uniformly softened distant grove.
export async function renderGrove(doc) {
  const image = new Image();
  image.src = new URL('../../grove.png', import.meta.url).href;
  await image.decode();
  const size = 448;
  function layer(width, source) {
    const canvas = doc.createElement('canvas');
    canvas.width = canvas.height = width;
    const ctx = canvas.getContext('2d');
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(source, 0, 0, width, width);
    return ctx;
  }
  const grove = layer(size, layer(154, image).canvas);
  // Trace the near canopy, trunks, foliage and platform in grove.png coordinates.
  // Within the foliage, let blue-green gaps reveal the distant layer.
  const near = layer(size, image);
  const leaves = near.getImageData(0, 0, size, size);
  const scale = size / 1254;
  const silhouette = new Path2D([
    'M0 0 H1254 V1254 H0 Z',
    'M185 455 L212 305 L282 270 L305 224 L385 206 L438 157',
    'L485 130 L553 115 L590 70 L680 51 L803 56 L884 31',
    'L959 91 L1064 111 L1094 165 L1040 200 L1020 282',
    'L1092 327 L1090 407 L1054 478 L1050 541 L982 534',
    'L920 567 L900 679 L857 735 L800 737 L748 785',
    'Q640 783 548 785 L545 759 L517 745 L528 695',
    'L501 666 L463 676 L405 658 L352 680 L361 568 L308 560',
    'L299 496 L237 480 Z',
  ].join(' '));
  near.save();
  near.scale(scale, scale);
  near.clip(silhouette, 'evenodd');
  near.clearRect(0, 0, 1254, 1254);
  near.restore();
  const mask = near.getImageData(0, 0, size, size);
  for (let i = 0; i < leaves.data.length; i += 4) {
    const x = (i / 4 % size) / scale;
    const y = Math.floor(i / 4 / size) / scale;
    const canopy = y < 222 || (x < 282 && y < 446) ||
      (x > 1045 && y < 540) || (x > 388 && x < 408 && y < 353);
    const leaf = Math.max(0, Math.min(1, (114 - leaves.data[i + 2]) / 48));
    const solid = 1 - mask.data[i + 3] / 255;
    leaves.data[i + 3] = 255 * (y >= 785 || x < 184 || x > 1100
      ? 1 : canopy ? Math.max(solid, leaf) : solid * leaf);
  }
  near.putImageData(leaves, 0, 0);
  grove.drawImage(near.canvas, 0, 0);
  const frame = grove.getImageData(0, 0, size, size);
  for (let i = 0; i < frame.data.length; i += 4) {
    for (let c = i; c < i + 3; c++) {
      frame.data[c] = Math.round(frame.data[c] / 12) * 12;
    }
  }
  grove.putImageData(frame, 0, 0);
  doc.body.style.setProperty('--grove', 'url(' + grove.canvas.toDataURL() + ')');
}
