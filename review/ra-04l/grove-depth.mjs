// Render the title at a fixed pixel scale. The stone platform stays in focus.
// Two smaller render targets soften the canopy and skyline even on mobile Safari.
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
  const front = layer(size, image);
  const pixels = ctx => ctx.getImageData(0, 0, size, size);
  const plane = width => pixels(layer(size, layer(width, front.canvas).canvas)).data;
  const middle = plane(184), far = plane(94);
  const frame = pixels(front);
  const smooth = t => {
    const u = Math.min(1, Math.max(0, t));
    return u*u*(3-2*u);
  };
  for (let y = 0; y < size; y++) {
    const v = y / size;
    const skyline = 1 - smooth((v - .31) / .23);
    const platform = smooth((v - .575) / .065);
    for (let x = 0; x < size; x++) {
      const edge = smooth((Math.abs(x / size - .5) - .15) / .14);
      const depth = .88 * (1-platform) * (1-edge*.68);
      const haze = skyline * depth;
      const shade = 1 - .31*(1-smooth((v-.09)/.15));
      for (let c = 0; c < 3; c++) {
        const i = (y*size+x)*4+c;
        const distant = middle[i] + (far[i]-middle[i])*skyline*.84;
        const value = frame.data[i]*(1-depth) + distant*depth;
        const tinted = value*(1-.16*haze) + [122,184,174][c]*.16*haze;
        frame.data[i] = Math.round(tinted*shade/12)*12;
      }
    }
  }
  front.putImageData(frame, 0, 0);
  doc.body.style.setProperty('--grove', 'url('+front.canvas.toDataURL()+')');
}
