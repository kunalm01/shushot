/**
 * Share of pixels in an RGBA buffer whose colour falls in the range of human skin tones,
 * from the lightest to the darkest.
 *
 * Face detectors also fire on icons whose dots and lines sit like eyes and a mouth, and
 * those icons are almost always grey or a single flat colour. A face candidate with nearly no
 * skin-coloured pixels is therefore probably not a face.
 *
 * The test is the widely used YCbCr skin range (Cb 77 to 127, Cr 133 to 173), which depends
 * on hue rather than brightness and so covers every skin tone.
 */
export function skinShare({ data }) {
  let skin = 0;
  const pixels = data.length / 4;
  for (let i = 0; i < data.length; i += 4) {
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    const cb = 128 - 0.168736 * r - 0.331264 * g + 0.5 * b;
    const cr = 128 + 0.5 * r - 0.418688 * g - 0.081312 * b;
    if (cb >= 77 && cb <= 127 && cr >= 133 && cr <= 173) skin += 1;
  }
  return pixels ? skin / pixels : 0;
}
