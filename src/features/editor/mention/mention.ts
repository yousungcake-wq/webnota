import { mergeAttributes, Node } from '@tiptap/core'

/**
 * Inline mention (ED-I04, ED-I05): `kind=page` points at a view by id (its title is
 * looked up when rendering, so renames show everywhere); `kind=date` holds a local
 * `YYYY-MM-DD`; `kind=person` (ED-I09, M9-16, schema v27) a member of the page's shared
 * space by GitHub `login`. `reminder` is reserved for M10 (NT-02).
 *
 * This file is the schema only (no React): the chip UI is attached in `editorExtensions`.
 */
export interface MentionAttrs {
  kind: 'page' | 'date' | 'person'
  viewId: string | null
  /** kind=person: GitHub login */
  login: string | null
  date: string | null
  reminder: string | null
}

/** Plain-text label for copy / export; set by the editor once the workspace is available. */
let labelOf: (attrs: MentionAttrs) => string = (a) =>
  a.kind === 'date' ? (a.date ?? '') : a.kind === 'person' ? (a.login ?? '') : ''
export function setMentionLabeler(fn: (attrs: MentionAttrs) => string) {
  labelOf = fn
}

export const Mention = Node.create({
  name: 'mention',
  group: 'inline',
  inline: true,
  atom: true,
  selectable: true,
  draggable: false,
  addAttributes() {
    const data = (attr: string) => ({
      default: null,
      parseHTML: (el: HTMLElement) => el.getAttribute(attr),
      renderHTML: () => ({}), // written together in renderHTML below
    })
    return {
      kind: { default: 'page', parseHTML: (el) => el.getAttribute('data-kind') ?? 'page', renderHTML: () => ({}) },
      viewId: data('data-view-id'),
      date: data('data-date'),
      reminder: data('data-reminder'),
      login: data('data-login'),
    }
  },
  parseHTML() {
    return [{ tag: 'span[data-mention]' }]
  },
  renderHTML({ node, HTMLAttributes }) {
    const attrs = node.attrs as MentionAttrs
    const label = labelOf(attrs)
    const dom: Record<string, string> = { 'data-mention': '', class: 'mention', 'data-kind': attrs.kind }
    if (attrs.viewId) dom['data-view-id'] = attrs.viewId
    if (attrs.date) dom['data-date'] = attrs.date
    if (attrs.reminder) dom['data-reminder'] = attrs.reminder
    if (attrs.login) dom['data-login'] = attrs.login
    return ['span', mergeAttributes(HTMLAttributes, dom), attrs.kind === 'date' ? label : `@${label}`]
  },
  renderText({ node }) {
    const attrs = node.attrs as MentionAttrs
    return attrs.kind === 'date' ? labelOf(attrs) : `@${labelOf(attrs)}`
  },
})
