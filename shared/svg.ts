/** Inline SVG markup for icons Lucide cannot fill. Plain strings, shared so the client stays JSX-only. */
const BOOKMARK_PATH = "M6.5 3h11A1.5 1.5 0 0 1 19 4.5V21l-7-4.2L5 21V4.5A1.5 1.5 0 0 1 6.5 3z";
export const FOLLOW_ON_SVG = `<svg viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"><path d="${BOOKMARK_PATH}"/></svg>`;
export const FOLLOW_OFF_SVG = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="${BOOKMARK_PATH}"/></svg>`;
