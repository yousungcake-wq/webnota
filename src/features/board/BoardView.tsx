import { ChevronLeft, ChevronRight, Heart, MessageSquare, PenSquare, Pin, Search } from 'lucide-react'
import { use, useMemo, useState } from 'react'
import { getLang } from '@/core/i18n'
import { listPosts } from '@/core/model/board'
import type { ViewMeta } from '@/core/model/views'
import { href } from '@/core/store/router'
import { useViews } from '@/core/store/views'
import { hangulIncludes } from '@/core/text/hangul'
import { Button, IconButton } from '@/ui'
import { bt, loadBoardMessages } from './i18n'
import PostComposer from './PostComposer'
import './board.css'

const PER_PAGE = 20

/** A post's date in the list: the time today, the date otherwise (BD-02). */
export function postDate(at: number, now = Date.now()): string {
  const d = new Date(at)
  const locale = getLang() === 'ko' ? 'ko-KR' : 'en-US'
  const today = new Date(now).toDateString() === d.toDateString()
  return new Intl.DateTimeFormat(
    locale,
    today ? { hour: '2-digit', minute: '2-digit' } : { year: '2-digit', month: '2-digit', day: '2-digit' },
  ).format(d)
}

/**
 * A shared space's board (R6, spec/14 BD-02~03): notices on top, then the newest posts, 20 to
 * a page; find by title or author; "Write" opens a new post.
 */
export default function BoardView({ board, readOnly }: { board: ViewMeta; readOnly: boolean }) {
  use(loadBoardMessages())
  const views = useViews()
  const posts = useMemo(() => listPosts(views, board.id), [views, board.id])
  const [q, setQ] = useState('')
  const [page, setPage] = useState(0)
  const shown = q.trim() ? posts.filter((p) => hangulIncludes(p.title, q) || hangulIncludes(p.createdBy, q)) : posts
  const pages = Math.max(1, Math.ceil(shown.length / PER_PAGE))
  const at = Math.min(page, pages - 1)
  const rows = shown.slice(at * PER_PAGE, (at + 1) * PER_PAGE)

  // writing happens on a draft on this device; the post appears when it is posted (BD-03)
  const [composing, setComposing] = useState(false)
  if (composing) return <PostComposer board={board} onClose={() => setComposing(false)} />
  const write = () => setComposing(true)

  return (
    <div className="bd" data-board>
      <div className="bd-bar">
        <span className="bd-count">{bt('bd.count', { n: posts.length })}</span>
        <label className="search-box bd-search">
          <Search size={16} aria-hidden />
          <input
            type="search"
            placeholder={bt('bd.search')}
            aria-label={bt('bd.search')}
            value={q}
            onChange={(e) => {
              setQ(e.target.value)
              setPage(0)
            }}
          />
        </label>
        {!readOnly && (
          <Button variant="primary" size="sm" icon={PenSquare} onClick={write} data-board-write>
            {bt('bd.write')}
          </Button>
        )}
      </div>
      {rows.length ? (
        <ol className="bd-list" aria-label={board.title || bt('bd.title')}>
          <li className="bd-head" aria-hidden>
            <span className="bd-c-title">{bt('bd.colTitle')}</span>
            <span className="bd-c-author">{bt('bd.colAuthor')}</span>
            <span className="bd-c-date">{bt('bd.colDate')}</span>
            <span className="bd-c-likes">{bt('bd.colLikes')}</span>
          </li>
          {rows.map((p) => (
            <li key={p.id} className={`bd-row${p.pinned ? ' is-notice' : ''}`} data-post-id={p.id}>
              <a className="bd-link" href={href({ name: 'page', id: p.id })}>
                <span className="bd-c-title">
                  {p.pinned && (
                    <span className="bd-notice">
                      <Pin size={12} aria-hidden /> {bt('bd.notice')}
                    </span>
                  )}
                  <span className="bd-post-title">{p.title.trim() || bt('bd.untitled')}</span>
                  {p.commentCount > 0 && (
                    <span className="bd-comments" aria-label={bt('bd.comments', { n: p.commentCount })}>
                      <MessageSquare size={12} aria-hidden /> {p.commentCount}
                    </span>
                  )}
                </span>
                <span className="bd-c-author">{p.createdBy}</span>
                <span className="bd-c-date">{postDate(p.createdAt)}</span>
                <span className="bd-c-likes" aria-label={bt('bd.likes', { n: p.likeCount })}>
                  {p.likeCount > 0 && (
                    <>
                      <Heart size={12} aria-hidden /> {p.likeCount}
                    </>
                  )}
                </span>
              </a>
            </li>
          ))}
        </ol>
      ) : (
        <p className="bd-empty">{q.trim() ? bt('bd.noMatch') : bt('bd.empty')}</p>
      )}
      {pages > 1 && (
        <nav className="bd-pages" aria-label={bt('bd.page', { n: at + 1, total: pages })}>
          <IconButton icon={ChevronLeft} label={bt('bd.prev')} disabled={at === 0} onClick={() => setPage(at - 1)} />
          <span>{bt('bd.page', { n: at + 1, total: pages })}</span>
          <IconButton
            icon={ChevronRight}
            label={bt('bd.next')}
            disabled={at >= pages - 1}
            onClick={() => setPage(at + 1)}
          />
        </nav>
      )}
    </div>
  )
}
