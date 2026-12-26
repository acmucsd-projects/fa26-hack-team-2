// Sizes shared by the bubble figures. All in SVG units.

// Room around a morphing bubble for its curved name.
export const MORPH_PAD = 36
export const morphSize = (radius) => 2 * radius + 2 * MORPH_PAD

// The macro rings: outer radius and a small margin.
export const MACRO_RADIUS = 100
export const MACRO_PAD = 8
export const macroSize = () => 2 * MACRO_RADIUS + 2 * MACRO_PAD

// How long each direction of the bubble <-> ring change takes.
export const BUBBLE_TO_RING_MS = 300 // "steps" style
export const CROSSFADE_MS = 200 // "crossfade" style
export const RING_TO_BUBBLE_MS = 300 // both styles

// Adding food: how long a dot takes to fly into a figure, and the gap between
// one item's dots and the next item's.
export const DOT_FLIGHT_MS = 460
export const DOT_ITEM_GAP_MS = 140
// How long the used disc takes to grow to its new size.
export const FILL_MS = 300
