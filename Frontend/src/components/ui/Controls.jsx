import { Component, useState, useEffect } from 'react'
import {
  Dialog,
  DialogContent,
  DialogTitle,
  Menu,
  MenuItem,
  Skeleton,
  Tooltip,
} from '@mui/material'
import { AlertCircle, Check, ChevronDown, Search, X } from 'lucide-react'
import toast from 'react-hot-toast'
import { errorText } from '../../utils/api'
export const date = (d) =>
  d
    ? new Date(d).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' })
    : 'Not available'
export function save(blob, name) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 10000)
}
export function Icon({ label, icon: Glyph, className = '', ...props }) {
  return (
    <Tooltip title={label}>
      <button type="button" className={'icon ' + className} aria-label={label} {...props}>
        <Glyph />
      </button>
    </Tooltip>
  )
}
export function Brand() {
  return (
    <span className="brand">
      <img alt="" src="/logo.svg" />
      FinChat AI
    </span>
  )
}
export function Dropdown({ label, icon: Glyph, children, items, className = '', disabled }) {
  const [anchor, open] = useState(null)
  return (
    <>
      <Tooltip title={label}>
        <button
          type="button"
          disabled={disabled}
          aria-label={label}
          aria-haspopup="menu"
          aria-expanded={!!anchor}
          className={(children ? 'control ' : 'icon ') + className}
          onClick={(e) => open(e.currentTarget)}
        >
          {Glyph && <Glyph />}
          {children}
          {children && <ChevronDown size={15} />}
        </button>
      </Tooltip>
      <Menu open={!!anchor} anchorEl={anchor} onClose={() => open(null)}>
        {items.filter(Boolean).map(([name, action, I, active], i) => (
          <MenuItem
            key={i}
            disabled={!action}
            selected={!!active}
            onClick={() => {
              open(null)
              action()
            }}
          >
            {I && <I />}
            {name}
            {active && <Check />}
          </MenuItem>
        ))}
      </Menu>
    </>
  )
}
export function Modal({ title, close, children, size = 'xs' }) {
  return (
    <Dialog open onClose={close} fullWidth maxWidth={size} aria-label={title}>
      <DialogTitle component="div" className="row">
        <h2 className="grow">{title}</h2>
        {close && <Icon label="Close" icon={X} onClick={close} />}
      </DialogTitle>
      <DialogContent>{children}</DialogContent>
    </Dialog>
  )
}
export function Confirm({ action, close }) {
  const [busy, set] = useState(false)
  return (
    <Modal title={action.title} close={!busy ? close : undefined}>
      <form
        className="stack"
        onSubmit={async (e) => {
          e.preventDefault()
          if (busy) return
          const name = e.target.elements.namedItem('name')?.value.trim()
          if (name === '') return toast.error('Enter a name.')
          set(true)
          try {
            await action.run(name)
            close()
          } catch (err) {
            toast.error(errorText(err))
            set(false)
          }
        }}
      >
        {action.text && <p>{action.text}</p>}
        {action.value != null && (
          <label>
            Name
            <input name="name" required maxLength={150} autoFocus defaultValue={action.value} />
          </label>
        )}
        <div className="row end">
          <button type="button" className="btn" disabled={busy} onClick={close}>
            Cancel
          </button>
          <button disabled={busy} className={'btn ' + (action.danger ? 'destructive' : 'primary')}>
            {busy ? 'Saving…' : action.submit || 'Save'}
          </button>
        </div>
      </form>
    </Modal>
  )
}
export function PageHeader({ title, description, children }) {
  return (
    <header className="row wrap pageHead">
      <div className="grow">
        <h1>{title}</h1>
        <p>{description}</p>
      </div>
      {children}
    </header>
  )
}
export function Empty({ icon: I, title, children }) {
  return (
    <div className="empty">
      {I && (
        <div className="emptyIconWrap">
          <I size={26} />
        </div>
      )}
      <h3>{title}</h3>
      {children}
    </div>
  )
}
export function Problem({ error, retry }) {
  return (
    <div role="alert" className="problem row wrap">
      <AlertCircle />
      <span className="grow">{typeof error === 'string' ? error : errorText(error)}</span>
      {retry && (
        <button className="btn" onClick={retry}>
          Retry
        </button>
      )}
    </div>
  )
}
export function Loading() {
  return (
    <div className="stack loading" role="status" aria-label="Loading">
      <Skeleton width="40%" height={30} />
      <Skeleton height={60} />
      <Skeleton height={80} />
    </div>
  )
}
export function SearchInput({ value, set, placeholder }) {
  return (
    <label className="search row">
      <Search />
      <input
        type="search"
        aria-label={placeholder}
        placeholder={placeholder}
        value={value}
        onChange={(e) => set(e.target.value)}
      />
    </label>
  )
}
export function Pager({ page, pages, set }) {
  return (
    pages > 1 && (
      <footer className="row end pager">
        <button className="btn" disabled={!page} onClick={() => set(page - 1)}>
          Previous
        </button>
        {page + 1} / {pages}
        <button className="btn" disabled={page + 1 >= pages} onClick={() => set(page + 1)}>
          Next
        </button>
      </footer>
    )
  )
}
export function useDebounce(value) {
  const [v, set] = useState(value)
  useEffect(() => {
    const id = setTimeout(() => set(value), 250)
    return () => clearTimeout(id)
  }, [value])
  return v
}
export class Boundary extends Component {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  render() {
    return this.state.failed ? (
      <Problem error="This view could not load." retry={() => location.reload()} />
    ) : (
      this.props.children
    )
  }
}
