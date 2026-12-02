import { describe, expect, it } from 'vitest'
import { availableLayouts, VIEW_LAYOUTS } from './newView'

describe('new view layouts (WS-11)', () => {
  it('offers the four layouts; the canvas only behind its flag while R5 is built', () => {
    expect(VIEW_LAYOUTS.map((l) => l.layout)).toEqual(['document', 'grid', 'board', 'calendar', 'canvas'])
    expect(availableLayouts().map((l) => l.layout)).toEqual(['document', 'grid', 'board', 'calendar'])
  })
})
