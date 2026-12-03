/** Shared space boards (R6, spec/14): lazy chunks, never in the start-up bundle. */
export const loadBoardView = () => import('./BoardView')
export const loadPostPanel = () => import('./PostPanel')
