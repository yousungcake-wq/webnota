import type { Migration } from '../migrate'

/**
 * v30 → v31 (R6-01, spec/14): boards — a shared space may hold a view of kind `board`, and
 * posts (`post: true` document views under it) whose documents carry `comments` and `likes`.
 * An older app would not know the kind: read-only. Version stamp only.
 */
export const v31Board: Migration = {
  version: 31,
  name: 'board',
  up() {},
}
