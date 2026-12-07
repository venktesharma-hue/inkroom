import { renderStyle } from "./filters";
import type { Controls } from "./styles";
self.onmessage = ({
  data,
}: {
  data: {
    pixels: Uint8ClampedArray;
    width: number;
    height: number;
    controls: Controls;
    mask?: Uint8ClampedArray;
  };
}) => {
  try {
    const pixels = renderStyle(
      data.pixels,
      data.width,
      data.height,
      data.controls,
      data.mask,
    );
    self.postMessage({ pixels }, { transfer: [pixels.buffer] });
  } catch (error) {
    self.postMessage({ error: String(error) });
  }
};
