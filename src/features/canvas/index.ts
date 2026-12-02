/** Canvas pages (R5, spec/13): a lazy chunk, never in the start-up bundle. */
export const loadCanvasView = () => import('./CanvasView')
