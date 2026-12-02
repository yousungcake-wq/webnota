import { describe, expect, it } from 'vitest'
import { availableLayouts, VIEW_LAYOUTS } from './newView'

describe('new view layouts (WS-11)', () => {
  it('offers a document, three database layouts and a canvas (R5)', () => {
    expect(VIEW_LAYOUTS.map((l) => l.layout)).toEqual(['document', 'grid', 'board', 'calendar', 'canvas'])
    expect(availableLayouts().map((l) => l.layout)).toEqual(['document', 'grid', 'board', 'calendar', 'canvas'])
  })
})
