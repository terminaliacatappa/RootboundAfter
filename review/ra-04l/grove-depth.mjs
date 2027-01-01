// One sampling scale across the entire grove keeps the softness uniform.
export async function renderGrove(doc) {
  const image = new Image();
  image.src = new URL('../../grove.png', import.meta.url).href;
  await image.decode();
  const size = 288;
  function layer(width, source) {
    const canvas = doc.createElement('canvas');
    canvas.width = canvas.height = width;
    const ctx = canvas.getContext('2d');
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(source, 0, 0, width, width);
    return ctx;
  }
  const grove = layer(size, layer(154, image).canvas);
  const frame = grove.getImageData(0, 0, size, size);
  for (let i = 0; i < frame.data.length; i += 4) {
    for (let c = i; c < i + 3; c++) {
      frame.data[c] = Math.round(frame.data[c] / 12) * 12;
    }
  }
  grove.putImageData(frame, 0, 0);
  doc.body.style.setProperty('--grove', 'url(' + grove.canvas.toDataURL() + ')');
}
