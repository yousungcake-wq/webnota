/** Canvas mode (R5, spec/13): lazy chunks, never in the start-up bundle. */
export const loadCanvasView = () => import('./CanvasView')
export const loadPageNotes = () => import('./PageNotes')
