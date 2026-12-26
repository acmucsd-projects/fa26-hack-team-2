// Pointing at a row (or moving keyboard focus into it) previews one serving
// on the lunchbox; leaving it ends the preview. See LunchTray's `preview`.
export function previewHandlers(onPreview, amounts) {
  if (!onPreview) return {}
  return {
    onPointerEnter: () => onPreview(amounts),
    onPointerLeave: () => onPreview(null),
    onFocus: () => onPreview(amounts),
    onBlur: () => onPreview(null),
  }
}
