import { renderStyle } from "./filters";
import { adjustPhoto, photoHistogram, type PhotoSettings } from "./photo";
import type { Controls } from "./styles";
self.onmessage = ({
  data,
}: {
  data: {
    pixels: Uint8ClampedArray;
    width: number;
    height: number;
    controls: Controls;
    photo: PhotoSettings;
    photoOnly: boolean;
    mask?: Uint8ClampedArray;
  };
}) => {
  try {
    const adjusted = adjustPhoto(
      data.pixels,
      data.width,
      data.height,
      data.photo,
    );
    const histogram = photoHistogram(adjusted);
    // Some filters composite in place. Preserve the developed base for partial-strength blends.
    const base =
      !data.photoOnly && adjusted !== data.pixels ? adjusted : undefined;
    const pixels = data.photoOnly
      ? adjusted
      : renderStyle(
          base ? adjusted.slice() : adjusted,
          data.width,
          data.height,
          data.controls,
          data.mask,
        );
    self.postMessage(
      { pixels, base, histogram },
      { transfer: base ? [pixels.buffer, base.buffer] : [pixels.buffer] },
    );
  } catch (error) {
    self.postMessage({ error: String(error) });
  }
};
