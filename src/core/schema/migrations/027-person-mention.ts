import type { Migration } from '../migrate'

/**
 * v26 → v27 (M9-16, ED-I09): person mentions — the `mention` node gets `kind: 'person'`
 * and a `login` attribute (default null). An older app would drop the unknown attribute
 * when it rewrites a paragraph holding one: read-only. Version stamp only.
 */
export const v27PersonMention: Migration = {
  version: 27,
  name: 'person-mention',
  up() {},
}
