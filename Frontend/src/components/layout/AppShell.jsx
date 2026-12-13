import {
  createContext,
  lazy,
  Suspense,
  useCallback,
  useContext,
  useEffect,
  useState,
  useRef,
} from 'react'
import { Outlet, useNavigate, useLocation, useSearchParams } from 'react-router-dom'
import { Drawer, useMediaQuery } from '@mui/material'
import {
  Menu,
  Sun,
  Moon,
  Monitor,
  Archive,
  Trash2,
  Pencil,
  Pin,
  PinOff,
  ArchiveRestore,
} from 'lucide-react'
import toast from 'react-hot-toast'
import { chats, docs, errorText } from '../../utils/api'
import { useAuth } from '../../contexts/AuthContext'
import { useTheme } from '../../contexts/ThemeContext'
import { Boundary, Confirm, Dropdown, Icon, Loading, Problem } from '../ui/Controls'
import Sidebar, { SearchDialog } from './Sidebar'
import './shell.css'
const Upload = lazy(() => import('../../features/documents/Upload'))
const Preview = lazy(() => import('../../features/documents/Preview'))
const Workspace = createContext()
export const useWorkspace = () => useContext(Workspace)
export const titles = {
  documents: 'Document Library',
  analytics: 'Financial Analytics',
  compare: 'Compare Documents',
  reports: 'Reports',
  settings: 'Settings',
  admin: 'Administration',
  dashboard: 'Workspace usage',
}
export function ThemeToggle() {
  const { theme, setTheme } = useTheme()
  const modes = { light: Sun, dark: Moon, system: Monitor }
  return (
    <Dropdown
      label="Appearance"
      icon={modes[theme] || Monitor}
      items={Object.entries(modes).map(([v, I]) => [
        v[0].toUpperCase() + v.slice(1),
        () => setTheme(v),
        I,
        v === theme,
      ])}
    />
  )
}
export function Header({ children }) {
  const { toggle, mobile } = useWorkspace()
  return (
    <header className="topbar row">
      {mobile && <Icon icon={Menu} label="Open navigation" onClick={toggle} />}
      {children}
    </header>
  )
}
function useList(fetch) {
  const [list, set] = useState([]),
    [error, fail] = useState(),
    [loading, wait] = useState(true)
  const version = useRef(0),
    controller = useRef()
  const refresh = useCallback(() => {
    const task = ++version.current
    controller.current?.abort()
    controller.current = new AbortController()
    return fetch(controller.current.signal)
      .then((data) => {
        if (task === version.current) {
          set(data)
          fail(null)
        }
      })
      .catch((e) => {
        if (task === version.current) fail(e)
      })
      .finally(() => {
        if (task === version.current) wait(false)
      })
  }, [fetch])
  useEffect(() => {
    refresh()
    return () => {
      version.current++
      controller.current?.abort()
    }
  }, [refresh])
  return { list, error, loading, refresh, set }
}
export default function AppShell() {
  const { user } = useAuth(),
    navigate = useNavigate(),
    { pathname, key } = useLocation(),
    [query] = useSearchParams()
  const mobile = useMediaQuery('(max-width: 899px)'),
    narrow = useMediaQuery('(max-width: 1240px)')
  const [collapsed, collapse] = useState(() => localStorage.getItem('compact') === 'true'),
    [drawer, show] = useState(false)
  const [search, setSearch] = useState(false),
    [action, confirm] = useState(),
    [upload, setUpload] = useState(),
    [preview, inspect] = useState()
  const [models, setModels] = useState([]),
    [provider, choose] = useState(() => localStorage.getItem('ai:' + user._id) || 'auto')
  const history = useList(chats.list),
    library = useList(docs.list)
  const id = pathname === '/' ? query.get('chat') : null
  const current = history.list.find((c) => c._id === id)
  const processing = library.list.some((d) => ['processing', 'uploading'].includes(d.status))
  useEffect(() => {
    chats
      .models()
      .then(setModels)
      .catch(() => setModels([]))
  }, [])
  useEffect(() => {
    if (!processing) return
    const timer = setInterval(() => {
      if (!document.hidden) library.refresh()
    }, 4000)
    return () => clearInterval(timer)
  }, [processing, library.refresh])
  useEffect(() => {
    show(false)
    inspect(null)
    window.speechSynthesis?.cancel()
  }, [key])
  useEffect(() => {
    const handle = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setSearch(true)
      }
    }
    window.addEventListener('keydown', handle)
    return () => window.removeEventListener('keydown', handle)
  }, [])
  function toggle() {
    if (mobile) return show((v) => !v)
    localStorage.setItem('compact', String(!collapsed))
    collapse(!collapsed)
  }
  function openChat(chat, ids = []) {
    navigate(chat ? '/?chat=' + chat : ids.length ? '/?docs=' + ids.join(',') : '/')
  }
  async function create(title, featureUsed, sourceIds) {
    const c = await chats.create({ title, featureUsed, sourceIds })
    history.set((prev) => [c, ...prev])
    return c._id
  }
  async function change(c, patch) {
    try {
      const next = await chats.update(c._id, patch)
      history.set((prev) => prev.map((item) => (item._id === c._id ? next : item)))
    } catch (e) {
      toast.error(errorText(e))
      return false
    }
    return true
  }
  function conversationItems(c) {
    return [
      [
        'Rename',
        () =>
          confirm({
            title: 'Rename conversation',
            value: c.title,
            run: async (title) => {
              await chats.update(c._id, { title })
              history.refresh()
            },
          }),
        Pencil,
      ],
      [c.pinned ? 'Unpin' : 'Pin', () => change(c, { pinned: !c.pinned }), c.pinned ? PinOff : Pin],
      [
        c.archived ? 'Restore' : 'Archive',
        () => change(c, { archived: !c.archived }),
        c.archived ? ArchiveRestore : Archive,
      ],
      [
        'Delete',
        () =>
          confirm({
            title: 'Delete conversation?',
            text:
              'This permanently removes “' +
              c.title +
              '”, its messages and files originally uploaded here. Other chats may lose access to these files.',
            danger: true,
            submit: 'Delete',
            run: async () => {
              await chats.remove(c._id)
              if (id === c._id) openChat()
              history.refresh()
              library.refresh()
            },
          }),
        Trash2,
      ],
    ]
  }
  const value = {
    mobile,
    toggle,
    compact: collapsed && !mobile,
    search: () => setSearch(true),
    history,
    library,
    confirm,
    openChat,
    id,
    current,
    create,
    change,
    conversationItems,
    upload: (options = {}) => setUpload(options),
    inspect,
    models,
    provider,
    choose: (v) => {
      choose(v)
      localStorage.setItem('ai:' + user._id, v)
    },
  }
  return (
    <Workspace.Provider value={value}>
      <div className={'shell ' + (value.compact ? 'compact' : '')}>
        {mobile ? (
          <Drawer open={drawer} onClose={() => show(false)}>
            <Sidebar />
          </Drawer>
        ) : (
          <Sidebar />
        )}
        <main className="work">
          {pathname !== '/' && (
            <Header>
              <strong className="grow cut">{titles[pathname.slice(1)]}</strong>
              <ThemeToggle />
            </Header>
          )}
          <div className={pathname === '/' ? 'chatHost' : 'scrollPage'}>
            <Boundary key={pathname}>
              <Suspense fallback={<Loading />}>
                <Outlet />
              </Suspense>
            </Boundary>
          </div>
        </main>
        <Suspense fallback={<Loading />}>
          {preview && <Preview data={preview} drawer={narrow} close={() => inspect(null)} />}
          {upload && <Upload options={upload} close={() => setUpload(null)} />}
        </Suspense>
        {action && <Confirm action={action} close={() => confirm(null)} />}
        {search && <SearchDialog close={() => setSearch(false)} />}
      </div>
      {library.error && (
        <div className="notice">
          <Problem error="Could not load documents." retry={library.refresh} />
        </div>
      )}
    </Workspace.Provider>
  )
}
