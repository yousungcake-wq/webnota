import type { Dispatch, KeyboardEvent, SetStateAction } from 'react'
import type * as Y from 'yjs'
import { deleteElements, duplicateElements, moveElements, reorder, type Element } from '@/core/model/surface'
import { TOOL_KEYS, type Tool } from './MakeTools'

export interface BoardKeyContext {
  doc: Y.Doc
  readOnly: boolean
  selected: Set<string>
  selectedEdge: string | null
  all: Element[]
  undo: Y.UndoManager
  setSelected: Dispatch<SetStateAction<Set<string>>>
  setSelectedEdge: (id: string | null) => void
  setLabelEdit: (id: string | null) => void
  setTool: (t: Tool) => void
  open: (id: string) => void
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
  if (e.key === 'Enter' && selected.size === 1) {
    e.preventDefault()
    return c.open([...selected][0]!)
  }
  if (mod && key === 'a') {
    e.preventDefault()
    return c.setSelected(new Set(c.all.map((x) => x.id)))
  }
  if (readOnly || !selected.size) return
  const ids = [...selected]
  if (e.key === 'Delete' || e.key === 'Backspace') {
    e.preventDefault()
    deleteElements(doc, ids)
    c.setSelected(new Set())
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
