import type { Migration } from '../migrate'

/**
 * v27 → v28 (M10-00, NT-02): reminders — a database date cell may carry `reminder` (epoch
 * ms). An older app rewriting that cell would drop it: read-only. Date mentions already had
 * their `reminder` attribute. Version stamp only.
 */
export const v28Reminders: Migration = {
  version: 28,
  name: 'reminders',
  up() {},
}
