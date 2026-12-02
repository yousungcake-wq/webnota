import { describe, expect, it } from 'vitest'
import * as Y from 'yjs'
import { addMindChild, addMindmap, addMindSibling, deleteMindNode, mindNodes, mindOf } from './mindmap'
import { getElement, readElements } from './surface'

describe('mind maps', () => {
  it('adds children and siblings in order, lays them out to the right, deletes subtrees', () => {
    const doc = new Y.Doc()
    const root = addMindmap(doc, 0, 0, 'Topic')
    const kids = () =>
      readElements(doc)
        .filter((e) => mindOf(e)?.parent === root)
        .sort((a, b) => a.y - b.y)
    expect(kids()).toHaveLength(3)
    const [a, b] = kids()
    expect(a!.x).toBe(180 + 64)
    expect(a!.y).toBeLessThan(b!.y)
    // the three branches are centered on the root
    const ys = kids().map((k) => k.y + k.h / 2)
    expect((ys[0]! + ys[2]!) / 2).toBe(28)

    const s = addMindSibling(doc, a!.id)!
    expect(kids().map((k) => k.id)).toEqual([a!.id, s, b!.id, kids()[3]!.id])
    const g = addMindChild(doc, s, 'leaf')!
    expect(getElement(doc, g)!.x).toBe(getElement(doc, s)!.x + 140 + 64)

    expect(deleteMindNode(doc, s)).toBe(root)
    expect(getElement(doc, g)).toBeNull()
    expect(mindNodes(readElements(doc), root)).toHaveLength(4)
    deleteMindNode(doc, root)
    expect(mindNodes(readElements(doc), root)).toHaveLength(0)
  })
})
