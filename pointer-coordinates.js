// Standard PointerEvent coordinate normalization using clientX/Y and canvas rect.
export function pointerToCanvasUV(event, canvas) {
  if (!event || !canvas) return null;
  if (!Number.isFinite(event.clientX) || !Number.isFinite(event.clientY)) return null;
  const rect = canvas.getBoundingClientRect();
  if (!(rect.width > 0) || !(rect.height > 0)) return null;
  return {
    x: (event.clientX - rect.left) / rect.width,
    y: (event.clientY - rect.top) / rect.height,
  };
}
