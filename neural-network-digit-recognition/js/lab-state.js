/** 256 numbers from 0 to 1 with at least one stroke: only such an input may reach a network. */
export function hasDrawableInput(pixels) {
  return pixels?.length === 256 && pixels.every((value) => Number.isFinite(value) && value >= 0 && value <= 1) &&
    pixels.some((value) => value > 0);
}
