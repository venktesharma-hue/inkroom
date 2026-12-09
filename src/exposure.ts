// SPDX-License-Identifier: GPL-3.0-or-later
// Exposure scale adapted from darktable 4.8.1, src/iop/exposure.c
// Copyright (C) 2009-2023 darktable developers.
// Inkroom adaptation: TypeScript, adjustable black point, linearized sRGB input.
// https://github.com/darktable-org/darktable/blob/release-4.8.1/src/iop/exposure.c
export function exposureScale(stops: number, blackPoint: number) {
  const white = 2 ** -stops;
  return 1 / (white - blackPoint);
}
