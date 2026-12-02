import { useEffect, useRef, useState, type Dispatch, type RefObject, type SetStateAction } from 'react'
import { loadViewport, saveViewport, type Viewport } from './viewport'

/**
 * This device's view of a canvas (spec/13 §2: not synced): restored on open, saved a moment
 * after it changes and right away when leaving (a reload, another page). The ref holds the
 * latest view for event handlers.
 */
export function useSavedViewport(pageId: string): [Viewport, Dispatch<SetStateAction<Viewport>>, RefObject<Viewport>] {
  const [view, setView] = useState<Viewport>(() => loadViewport(pageId) ?? { x: 80, y: 60, z: 1 })
  const viewRef = useRef(view)
  useEffect(() => {
    viewRef.current = view
    const t = setTimeout(() => saveViewport(pageId, view), 300)
    return () => clearTimeout(t)
  }, [pageId, view])
  useEffect(() => {
    const save = () => saveViewport(pageId, viewRef.current)
    window.addEventListener('pagehide', save)
    return () => {
      window.removeEventListener('pagehide', save)
      save()
    }
  }, [pageId])
  return [view, setView, viewRef]
}
