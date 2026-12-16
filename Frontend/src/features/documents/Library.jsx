import { useAuth } from '../../contexts/AuthContext'
import { useState } from 'react'
import {
  ArrowDown,
  ArrowUp,
  Ellipsis,
  Eye,
  FilePlus2,
  FolderOpen,
  LayoutGrid,
  List,
  MessageSquarePlus,
  Pencil,
  Trash2,
  Upload,
} from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { useWorkspace } from '../../components/layout/AppShell'
import {
  Dropdown,
  Empty,
  Icon,
  Loading,
  PageHeader,
  Pager,
  SearchInput,
  date,
} from '../../components/ui/Controls'
import {
  Status,
  category,
  bytes,
  FileIcon,
  useFileActions,
  download,
  Download,
  RotateCw,
} from './FileControls'
function DocumentItem({ doc, grid, checked, toggle }) {
  const a = useFileActions(doc)
  const select = (
    <input
      type="checkbox"
      aria-label={'Select ' + doc.fileName}
      checked={checked}
      onChange={toggle}
    />
  )
  const name = (
    <button className="row filename" onClick={a.preview} title={doc.fileName}>
      <FileIcon name={doc.fileName} />
      <span className="cut">{doc.fileName}</span>
    </button>
  )
  const menu = (
    <Dropdown
      label={'Actions for ' + doc.fileName}
      icon={Ellipsis}
      items={[
        ['Preview', a.preview, Eye],
        doc.status === 'processed' && ['Start conversation', a.chat, MessageSquarePlus],
        ['Rename', a.rename, Pencil],
        ['Download', () => download(doc), Download],
        doc.status === 'processed' && ['Rebuild index', a.reindex, RotateCw],
        a.retry && ['Retry processing', a.retry, RotateCw],
        ['Delete', a.remove, Trash2],
      ]}
    />
  )
  const type = doc.fileName.split('.').pop().toUpperCase()
  const info =
    type + ' · ' + bytes(doc.fileSize) + (doc.pageCount ? ' · ' + doc.pageCount + ' pages' : '')
  if (grid)
    return (
      <article className="panel interactive stack">
        <div className="row">
          {select}
          <div className="grow" />
          {menu}
        </div>
        {name}
        <small>
          {info} · {date(doc.createdAt)}
        </small>
        <Status doc={doc} />
      </article>
    )
  return (
    <tr>
      <td>{select}</td>
      <td>{name}</td>
      <td>
        <Status doc={doc} />
      </td>
      <td>
        {category(doc.fileName) || 'Document'} · {type}
      </td>
      <td className="num">{bytes(doc.fileSize)}</td>
      <td className="num">{doc.pageCount || '—'}</td>
      <td>{date(doc.createdAt)}</td>
      <td>{date(doc.lastAnalyzed)}</td>
      <td>{menu}</td>
    </tr>
  )
}
export default function Library() {
  const { user } = useAuth()
  const { library, upload, openChat } = useWorkspace(),
    go = useNavigate()
  const [term, set] = useState(''),
    [filter, status] = useState(''),
    [grid, view] = useState(false),
    [selected, choose] = useState([]),
    [page, show] = useState(0),
    [sort, order] = useState('createdAt'),
    [asc, dir] = useState(false)
  const all = library.list
    .filter(
      (d) =>
        (!filter || filter === d.status) && d.fileName.toLowerCase().includes(term.toLowerCase()),
    )
    .sort(
      (a, b) =>
        (asc ? 1 : -1) *
        String(a[sort] ?? '').localeCompare(String(b[sort] ?? ''), undefined, { numeric: true }),
    )
  const pages = Math.ceil(all.length / 12),
    index = Math.max(0, Math.min(page, pages - 1)),
    rows = all.slice(index * 12, (index + 1) * 12)
  const ids = library.list
    .filter((d) => selected.includes(d._id) && d.status === 'processed')
    .map((d) => d._id)
  const items = rows.map((doc) => (
    <DocumentItem
      key={doc._id}
      {...{ doc, grid }}
      checked={selected.includes(doc._id)}
      toggle={() =>
        choose(
          selected.includes(doc._id)
            ? selected.filter((x) => x !== doc._id)
            : [...selected, doc._id],
        )
      }
    />
  ))
  const Arrow = asc ? ArrowUp : ArrowDown
  return (
    <div className="page">
      <PageHeader
        title="Document Library"
        description="Manage your sources and choose files for analysis."
      >
        <button className="btn primary" onClick={() => upload()}>
          <Upload />
          Upload documents
        </button>
      </PageHeader>
      <div className="row wrap">
        <SearchInput
          placeholder="Search documents"
          value={term}
          set={(v) => {
            set(v)
            show(0)
          }}
        />
        <select
          aria-label="Processing status"
          value={filter}
          onChange={(e) => {
            status(e.target.value)
            show(0)
          }}
        >
          <option value="">All statuses</option>
          <option value="processed">Ready</option>
          <option value="processing">Processing</option>
          <option value="failed">Failed</option>
        </select>
        <Icon label="List view" icon={List} aria-pressed={!grid} onClick={() => view(false)} />
        <Icon label="Grid view" icon={LayoutGrid} aria-pressed={grid} onClick={() => view(true)} />
      </div>
      {selected.length > 0 && (
        <div className="row wrap bulkBar">
          <strong className="grow">{ids.length} ready</strong>
          <button className="control" onClick={() => choose([])}>
            Clear
          </button>
          {ids.length > 10 && <small>Choose at most ten ready files.</small>}
          {ids.length > 0 && ids.length <= 10 && (
            <>
              <button className="btn blue" onClick={() => openChat(null, ids)}>
                Chat
              </button>
              {['admin', 'analyst'].includes(user.role) && (
                <button
                  className="btn purple"
                  onClick={() => go('/analytics?docs=' + ids.join(','))}
                >
                  Analyze
                </button>
              )}
            </>
          )}
        </div>
      )}
      {library.loading ? (
        <Loading />
      ) : library.error ? (
        <p>Document list unavailable.</p>
      ) : !rows.length ? (
        <Empty
          icon={library.list.length ? FolderOpen : FilePlus2}
          title={library.list.length ? 'No matching files' : 'Your library is empty'}
        >
          <p>
            {library.list.length
              ? 'Try another search or filter.'
              : 'Upload a financial report or statement to get started.'}
          </p>
        </Empty>
      ) : grid ? (
        <div className="cards">{items}</div>
      ) : (
        <div className="tableWrap">
          <table>
            <thead>
              <tr>
                <th>
                  <input
                    type="checkbox"
                    aria-label="Select this page"
                    checked={rows.every((d) => selected.includes(d._id))}
                    onChange={(e) =>
                      choose(
                        e.target.checked
                          ? [...new Set([...selected, ...rows.map((d) => d._id)])]
                          : selected.filter((x) => !rows.some((d) => d._id === x)),
                      )
                    }
                  />
                </th>
                {Object.entries({
                  fileName: 'Document',
                  status: 'Status',
                  fileType: 'Type',
                  fileSize: 'Size',
                  pageCount: 'Pages',
                  createdAt: 'Uploaded',
                  lastAnalyzed: 'Last analyzed',
                }).map(([k, title]) => (
                  <th key={k} aria-sort={sort === k ? (asc ? 'ascending' : 'descending') : 'none'}>
                    <button
                      className="row"
                      onClick={() => {
                        order(k)
                        dir(sort === k ? !asc : true)
                        show(0)
                      }}
                    >
                      {title}
                      {sort === k && <Arrow size={14} />}
                    </button>
                  </th>
                ))}
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>{items}</tbody>
          </table>
        </div>
      )}
      <Pager page={index} pages={pages} set={show} />
    </div>
  )
}
