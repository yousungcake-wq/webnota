import { Search } from 'lucide-react'
import { useMemo, useState } from 'react'
import { isAlive } from '@/core/model/views'
import { useViews } from '@/core/store/views'
import { hangulIncludes } from '@/core/text/hangul'
import { displayTitle, ViewIcon } from '@/features/page'
import { Dialog } from '@/ui'
import { ct } from './i18n'

/** Picks a page to put on the canvas as a card (CV-07): every live page but this one, searchable. */
export function PagePicker({
  exclude,
  onPick,
  onClose,
}: {
  exclude: string
  onPick: (id: string) => void
  onClose: () => void
}) {
  const views = useViews()
  const [q, setQ] = useState('')
  const pages = useMemo(() => {
    const byId = new Map(views.map((v) => [v.id, v]))
    return views.filter((v) => v.id !== exclude && !v.embedded && isAlive(byId, v.id))
  }, [views, exclude])
  const shown = q.trim() ? pages.filter((v) => hangulIncludes(displayTitle(v.title), q)) : pages
  return (
    <Dialog title={ct('cv.pickPage')} onClose={onClose}>
      <label className="search-box move-search">
        <Search size={18} />
        <input
          data-autofocus
          type="search"
          placeholder={ct('cv.searchPage')}
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
      </label>
      <div className="move-list" role="listbox" aria-label={ct('cv.pickPage')}>
        {shown.map((v) => (
          <button
            key={v.id}
            type="button"
            role="option"
            aria-selected={false}
            className="move-item"
            onClick={() => {
              onPick(v.id)
              onClose()
            }}
          >
            <span className="tree-icon">
              <ViewIcon icon={v.icon} layout={v.layout} />
            </span>
            <span className="move-label">{displayTitle(v.title)}</span>
          </button>
        ))}
        {!shown.length && <p className="cv-picker-empty">{ct('cv.noPages')}</p>}
      </div>
    </Dialog>
  )
}
