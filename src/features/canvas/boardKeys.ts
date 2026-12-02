import type { Dispatch, KeyboardEvent, SetStateAction } from 'react'
import type * as Y from 'yjs'
import {
  deleteElements,
  duplicateElements,
  groupElements,
  moveElements,
  reorder,
  ungroup,
  type Element,
} from '@/core/model/surface'
import { addMindChild, addMindSibling, deleteMindNode, mindOf } from '@/core/model/mindmap'
import { copyElements, pasteElements } from './clipboard'
import { TOOL_KEYS, type Tool } from './MakeTools'

export interface BoardKeyContext {
  doc: Y.Doc
  readOnly: boolean
  selected: Set<string>
  selectedEdge: string | null
  all: Element[]
  /** Every element (connectors included), for copying. */
  everything: Element[]
  /** Where a paste goes (board point). */
  pasteAt: () => { x: number; y: number }
  undo: Y.UndoManager
  setSelected: Dispatch<SetStateAction<Set<string>>>
  setSelectedEdge: (id: string | null) => void
  setLabelEdit: (id: string | null) => void
  setTool: (t: Tool) => void
  open: (id: string) => void
  setTextEdit: (id: string | null) => void
  fit: () => void
  zoom100: () => void
}

/** The board's keys (spec/13 §3): tools, zoom, undo, and what to do with the selection. */
export function boardKey(e: KeyboardEvent, c: BoardKeyContext): void {
  const { doc, readOnly, selected, selectedEdge } = c
  const mod = e.metaKey || e.ctrlKey
  const key = e.key.toLowerCase()
  if (e.key === 'Escape') {
    c.setTool('select')
    c.setSelectedEdge(null)
    return c.setSelected(new Set())
  }
  if (e.shiftKey && !mod && !e.altKey && (e.code === 'Digit1' || e.code === 'Digit0')) {
    e.preventDefault() // Shift+1: everything, Shift+0: 100% (CV-02)
    return e.code === 'Digit1' ? c.fit() : c.zoom100()
  }
  if (!mod && !e.altKey && !e.shiftKey && TOOL_KEYS[key] && (!readOnly || TOOL_KEYS[key] !== 'note')) {
    e.preventDefault()
    return c.setTool(TOOL_KEYS[key])
  }
  if (!readOnly && selectedEdge && (e.key === 'Delete' || e.key === 'Backspace')) {
    e.preventDefault()
    deleteElements(doc, [selectedEdge])
    return c.setSelectedEdge(null)
  }
  if (!readOnly && selectedEdge && e.key === 'Enter') {
    e.preventDefault()
    return c.setLabelEdit(selectedEdge)
  }
  if (!readOnly && mod && key === 'z') {
    e.preventDefault()
    if (e.shiftKey) c.undo.redo()
    else c.undo.undo()
    return
  }
  if (!readOnly && mod && key === 'y') {
    e.preventDefault()
    c.undo.redo()
    return
  }
  // a mind map node (CV-12): Tab = child, Enter = sibling, Delete = with its branch
  const one = selected.size === 1 ? c.all.find((x) => selected.has(x.id)) : undefined
  if (!readOnly && one && mindOf(one) && !mod) {
    const next =
      e.key === 'Tab' ? addMindChild(doc, one.id) : e.key === 'Enter' ? addMindSibling(doc, one.id) : undefined
    if (next) {
      e.preventDefault()
      c.setSelected(new Set([next]))
      return c.setTextEdit(next)
    }
    if (e.key === 'Delete' || e.key === 'Backspace') {
      e.preventDefault()
      const parent = deleteMindNode(doc, one.id)
      return c.setSelected(new Set(parent ? [parent] : []))
    }
  }
  if (e.key === 'Enter' && selected.size === 1) {
    e.preventDefault()
    return c.open([...selected][0]!)
  }
  if (mod && key === 'a') {
    e.preventDefault()
    return c.setSelected(new Set(c.all.map((x) => x.id)))
  }
  if (!readOnly && mod && key === 'v') {
    e.preventDefault()
    const ids = pasteElements(doc, c.pasteAt())
    if (ids.length) c.setSelected(new Set(ids))
    return
  }
  if (!selected.size) return
  const ids = [...selected]
  if (mod && (key === 'c' || key === 'x')) {
    // the selection and the connectors between its elements (CV-10)
    e.preventDefault()
    const sel = c.everything.filter(
      (x) =>
        selected.has(x.id) ||
        (x.type === 'connector' &&
          selected.has((x.props.from as { id?: string })?.id ?? '') &&
          selected.has((x.props.to as { id?: string })?.id ?? '')),
    )
    copyElements(doc, sel)
    if (key === 'c' || readOnly) return
  }
  if (readOnly) return
  if (mod && key === 'x') {
    deleteElements(
      doc,
      c.all.filter((x) => selected.has(x.id) && !x.locked).map((x) => x.id),
    )
    return c.setSelected(new Set())
  }
  if (mod && key === 'g') {
    e.preventDefault()
    if (e.shiftKey) {
      const groups = new Set(c.all.filter((x) => selected.has(x.id) && x.group).map((x) => x.group!))
      for (const g of groups) ungroup(doc, g)
    } else groupElements(doc, ids)
    return
  }
  if (e.key === 'Delete' || e.key === 'Backspace') {
    e.preventDefault()
    deleteElements(
      doc,
      c.all.filter((x) => selected.has(x.id) && !x.locked).map((x) => x.id),
    )
    c.setSelected(new Set(c.all.filter((x) => selected.has(x.id) && x.locked).map((x) => x.id))) // locked ones stay
  } else if (mod && key === 'd') {
    e.preventDefault()
    c.setSelected(new Set(duplicateElements(doc, ids)))
  } else if (mod && (e.key === ']' || e.key === '[')) {
    e.preventDefault()
    reorder(doc, ids, e.key === ']' ? (e.shiftKey ? 'front' : 'forward') : e.shiftKey ? 'back' : 'backward')
  } else if (e.key.startsWith('Arrow')) {
    e.preventDefault()
    const step = e.shiftKey ? 10 : 1
    const dx = e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0
    const dy = e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0
    moveElements(doc, ids, dx, dy)
  }
}
