import type { Migration } from '../migrate'

/**
 * v28 → v29 (R5-01, spec/13): canvas pages — a view may be `kind: 'canvas'` and its page
 * document holds `canvas` (cards), `edges` and `card:<id>` fragments. An older app would
 * take the page for a document: read-only. Version stamp only.
 */
export const v29Canvas: Migration = {
  version: 29,
  name: 'canvas',
  up() {},
}
