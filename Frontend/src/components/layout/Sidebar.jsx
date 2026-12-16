import { useEffect, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import {
  Archive,
  ChartNoAxesCombined,
  Ellipsis,
  Files,
  FileChartColumn,
  FolderOpen,
  GitCompareArrows,
  LogOut,
  MessageSquare,
  PanelLeft,
  PanelLeftOpen,
  Pin,
  Plus,
  Search,
  Settings,
  ShieldCheck,
  X,
} from 'lucide-react'
import { Tooltip } from '@mui/material'
import { useWorkspace, titles } from './AppShell'
import { canAccessAdmin, canAccessAnalytics } from '../../constants/permissions'
import { useTheme } from '../../contexts/ThemeContext'
import { useAuth } from '../../contexts/AuthContext'
import {
  Brand,
  Dropdown,
  Icon,
  Loading,
  Modal,
  Problem,
  SearchInput,
  useDebounce,
} from '../ui/Controls'
import { chats } from '../../utils/api'
const routes = [
  ['', MessageSquare, 'emerald'],
  ['documents', FolderOpen, 'blue'],
  ['analytics', ChartNoAxesCombined, 'purple'],
  ['compare', GitCompareArrows, 'orange'],
  ['reports', FileChartColumn, 'emerald'],
]
const groups = ['Pinned', 'Today', 'Yesterday', 'Previous 7 days', 'Previous 30 days', 'Older']
function bucket(c) {
  if (c.pinned) return 0
  const day = (d) => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate())
  const n = (day(new Date()) - day(new Date(c.updatedAt))) / 86400000
  return n <= 0 ? 1 : n === 1 ? 2 : n <= 7 ? 3 : n <= 30 ? 4 : 5
}
export function SearchDialog({ close }) {
  const [term, set] = useState(''),
    q = useDebounce(term.trim()),
    [results, update] = useState(),
    [error, fail] = useState()
  const { history, library, openChat, inspect } = useWorkspace()
  useEffect(() => {
    fail(null)
    update(null)
    if (!q) return
    const a = new AbortController()
    chats
      .search(q, a.signal)
      .then((r) => update(r.conversations))
      .catch((e) => {
        if (!a.signal.aborted) fail(e)
      })
    return () => a.abort()
  }, [q])
  const found = (q ? results : history.list.slice(0, 8)) || []
  const files = library.list
    .filter((f) => f.fileName.toLowerCase().includes(q.toLowerCase()))
    .slice(0, 12)
  return (
    <Modal title="Search workspace" size="sm" close={close}>
      <div className="stack">
        <SearchInput value={term} set={set} placeholder="Find chats, messages or documents" />
        {error ? (
          <Problem error={error} />
        ) : q && !results ? (
          <Loading />
        ) : (
          <div>
            {!found.length && !files.length && <p>No matches. Try another search.</p>}
            {found.map((c) => (
              <button
                key={c._id}
                className="navlink"
                onClick={() => {
                  openChat(c._id)
                  close()
                }}
              >
                <MessageSquare />
                <span className="cut">{c.title}</span>
              </button>
            ))}
            {files.map((doc) => (
              <button
                key={doc._id}
                className="navlink"
                onClick={() => {
                  inspect({ doc })
                  close()
                }}
              >
                <Files />
                <span className="cut">{doc.fileName}</span>
              </button>
            ))}
          </div>
        )}
      </div>
    </Modal>
  )
}
export default function Sidebar() {
  const { compact, toggle, mobile, history, search, openChat, id, conversationItems } =
    useWorkspace()
  const { theme, setTheme } = useTheme()
  const go = useNavigate(),
    { user, logout } = useAuth(),
    { pathname } = useLocation()
  const [archived, setArchive] = useState(false),
    [limit, setLimit] = useState(60)
  const filtered = history.list
    .filter((c) => !!c.archived === archived)
    .sort((a, b) => Number(!!b.pinned) - Number(!!a.pinned))
  const items = filtered.slice(0, limit)
  const name = user.name || user.email
  function nav([route, I, accent = 'emerald']) {
    const text = titles[route] || 'AI Chat',
      selected = pathname === '/' + route
    return (
      <Tooltip key={route} title={compact ? text : ''}>
        <Link
          to={route ? '/' + route : pathname === '/' ? location.pathname + location.search : '/'}
          aria-current={selected ? 'page' : undefined}
          aria-label={text}
          className={'navlink ' + (selected ? 'current ' + accent : '')}
        >
          <span className={'navIcon ' + accent}>
            <I size={17} />
          </span>
          {!compact && <span className="cut grow">{text}</span>}
        </Link>
      </Tooltip>
    )
  }
  return (
    <aside className={'sidebar ' + (compact ? 'mini' : '')} aria-label="Workspace navigation">
      <div className="row sideTop">
        {!compact && (
          <div className="grow">
            <Brand />
          </div>
        )}
        <Icon
          label={mobile ? 'Close navigation' : compact ? 'Expand sidebar' : 'Collapse sidebar'}
          icon={mobile ? X : compact ? PanelLeftOpen : PanelLeft}
          onClick={toggle}
        />
      </div>
      <button
        className="btn primary newChat"
        title="New chat"
        aria-label="New chat"
        onClick={() => {
          setArchive(false)
          openChat()
        }}
      >
        <Plus />
        {!compact && 'New chat'}
      </button>
      <button
        className="navlink"
        aria-label="Search workspace"
        title="Search workspace"
        onClick={search}
      >
        <Search />
        {!compact && (
          <>
            Search<kbd>Ctrl K</kbd>
          </>
        )}
      </button>
      <div className="sideScroll">
        <nav>
          {!compact && <div className="eyebrow">Workspace</div>}
          {routes
            .filter(
              ([path]) =>
                !['analytics', 'compare', 'reports'].includes(path) ||
                canAccessAnalytics(user.role),
            )
            .map(nav)}
          {canAccessAdmin(user.role) && nav(['admin', ShieldCheck, 'purple'])}
        </nav>
        {!compact && (
          <section className="recent">
            <div className="row">
              <strong className="grow">{archived ? 'Archived' : 'Conversations'}</strong>
              <Icon
                label={archived ? 'Show recent chats' : 'Archived chats'}
                icon={archived ? MessageSquare : Archive}
                onClick={() => setArchive(!archived)}
              />
            </div>
            {history.loading ? (
              <Loading />
            ) : history.error ? (
              <Problem error={history.error} retry={history.refresh} />
            ) : !items.length ? (
              <p className="small">
                {archived ? 'No archived chats.' : 'Your chats will appear here.'}
              </p>
            ) : (
              groups.map((title, i) => {
                const rows = items.filter((c) => bucket(c) === i)
                return rows.length ? (
                  <div key={title}>
                    <div className="eyebrow">{title}</div>
                    {rows.map((c) => (
                      <div
                        key={c._id}
                        className={'row chatLink ' + (id === c._id ? 'selected' : '')}
                      >
                        <Tooltip title={c.title}>
                          <button className="grow cut" onClick={() => openChat(c._id)}>
                            {c.pinned && <Pin size={13} />}
                            {c.title}
                          </button>
                        </Tooltip>
                        <Dropdown
                          icon={Ellipsis}
                          label={'Actions for ' + c.title}
                          items={conversationItems(c)}
                        />
                      </div>
                    ))}
                  </div>
                ) : null
              })
            )}
            {filtered.length > limit && (
              <button className="control" onClick={() => setLimit(limit + 60)}>
                Show more
              </button>
            )}
          </section>
        )}
      </div>
      <div className="sideFoot">{nav(['settings', Settings, 'blue'])}</div>
      <Dropdown
        className="account"
        label="Account menu"
        items={[
          ['Workspace usage', () => go('/dashboard'), ChartNoAxesCombined],
          ...['Light', 'Dark', 'System'].map((label) => [
            label + ' theme',
            () => setTheme(label.toLowerCase()),
            null,
            theme === label.toLowerCase(),
          ]),
          ['Sign out', logout, LogOut],
        ]}
      >
        <span className="avatarWrap">
          <span className="avatar">
            {name
              .trim()
              .split(/\s+/)
              .slice(0, 2)
              .map((n) => n[0])
              .join('')
              .toUpperCase()}
          </span>
          <span className="avatarDot" aria-hidden="true" />
        </span>
        {!compact && (
          <span className="grow cut">
            {name}
            <small className="cut">{user.email}</small>
          </span>
        )}
      </Dropdown>
    </aside>
  )
}
