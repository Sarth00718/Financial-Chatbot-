import { useState } from 'react'
import {
  Check,
  CircleAlert,
  FileImage,
  FileSpreadsheet,
  FileText,
  BookOpen,
  Download,
  RotateCw,
  UploadCloud,
} from 'lucide-react'
import toast from 'react-hot-toast'
import { Modal, SearchInput, save } from '../../components/ui/Controls'
import { useWorkspace } from '../../components/layout/AppShell'
import { docs, errorText } from '../../utils/api'
import './documents.css'
const formats = {
  '.pdf': 'Document',
  '.xlsx': 'Spreadsheet',
  '.xls': 'Spreadsheet',
  '.csv': 'Spreadsheet',
  '.txt': 'Document',
  '.png': 'Image',
  '.jpg': 'Image',
  '.jpeg': 'Image',
}
export const accept = Object.keys(formats).join(',')
export function category(name) {
  const dot = name.lastIndexOf('.')
  return dot > 0 ? formats[name.slice(dot).toLowerCase()] : undefined
}
export function FileIcon({ name = '' }) {
  const cat = category(name)
  const isPdf = name.toLowerCase().endsWith('.pdf')
  const I = { Image: FileImage, Spreadsheet: FileSpreadsheet }[cat] || FileText
  const tone =
    cat === 'Spreadsheet' ? 'emerald' : cat === 'Image' ? 'purple' : isPdf ? 'red' : 'blue'
  return (
    <span className={'fileIcon ' + tone}>
      <I size={17} />
    </span>
  )
}
export function bytes(n) {
  return !Number.isFinite(n)
    ? 'Not available'
    : n >= 1048576
      ? (n / 1048576).toFixed(1) + ' MB'
      : Math.ceil(n / 1024) + ' KB'
}
export function Status({ doc }) {
  const stage = {
    extracting: 'Extracting text',
    tables: 'Extracting tables',
    ocr: 'Running OCR',
    embedding: 'Generating embeddings',
    indexing: 'Indexing',
  }[doc.stage]
  return (
    <span role="status" className={'tag ' + doc.status}>
      {doc.status === 'processed' ? (
        <>
          <Check size={13} />
          Ready
        </>
      ) : doc.status === 'failed' ? (
        <>
          <CircleAlert size={13} />
          Failed
        </>
      ) : (
        <>
          <span className="statusDot orange" aria-hidden="true" />
          {stage || 'Processing'}
        </>
      )}
    </span>
  )
}
export async function download(doc) {
  try {
    save(await docs.file(doc._id), doc.fileName)
  } catch (e) {
    toast.error(errorText(e))
  }
}
export function useFileActions(doc) {
  const { library, confirm, openChat, inspect } = useWorkspace()
  async function run(task) {
    await task
    await library.refresh()
  }
  return {
    preview: () => inspect({ doc }),
    chat: () => openChat(null, [doc._id]),
    reindex: () =>
      confirm({
        title: 'Rebuild document index?',
        text: 'Reprocess the original with the configured extraction and embedding services.',
        submit: 'Rebuild',
        run: () => run(docs.retry(doc._id, true)),
      }),
    retry:
      doc?.status === 'failed' && category(doc.fileName)
        ? () => run(docs.retry(doc._id)).catch((e) => toast.error(errorText(e)))
        : undefined,
    rename: () =>
      confirm({
        title: 'Rename document',
        text: 'Keep the original file extension.',
        value: doc.fileName,
        run: (name) => run(docs.rename(doc._id, name)),
      }),
    remove: () =>
      confirm({
        title: 'Delete document?',
        danger: true,
        text: 'Remove “' + doc.fileName + '” from all chats? Existing messages and quotes remain.',
        submit: 'Delete',
        run: () => run(docs.remove(doc._id)),
      }),
  }
}
export function FilePicker({ selected, apply, close, add }) {
  const { library } = useWorkspace(),
    [term, set] = useState('')
  const ready = library.list.filter((d) => d.status === 'processed')
  const [ids, select] = useState(() => selected.filter((id) => ready.some((d) => d._id === id)))
  const filtered = ready.filter((d) => d.fileName.toLowerCase().includes(term.toLowerCase()))
  return (
    <Modal title="Choose documents" size="sm" close={close}>
      <div className="stack">
        <SearchInput value={term} set={set} placeholder="Search ready documents" />
        <div className="picker">
          {filtered.length ? (
            filtered.map((d) => (
              <label className="row" key={d._id}>
                <input
                  type="checkbox"
                  checked={ids.includes(d._id)}
                  disabled={!ids.includes(d._id) && ids.length >= 10}
                  onChange={(e) =>
                    select(e.target.checked ? [...ids, d._id] : ids.filter((id) => id !== d._id))
                  }
                />
                <FileIcon name={d.fileName} />
                <span className="cut" title={d.fileName}>
                  {d.fileName}
                </span>
              </label>
            ))
          ) : (
            <p>No ready documents found.</p>
          )}
        </div>
        <div className="row wrap end">
          {add && (
            <button
              className="btn"
              onClick={() => {
                close()
                add()
              }}
            >
              <UploadCloud />
              Upload
            </button>
          )}
          <button
            className="btn primary"
            disabled={ids.length > 10}
            onClick={() => {
              apply(ids)
              close()
            }}
          >
            Apply selection ({ids.length})
          </button>
        </div>
      </div>
    </Modal>
  )
}
export function Citations({ citations = [] }) {
  const { library, inspect } = useWorkspace()
  const valid = (citations || []).filter((c) => c && (c.filename || c.source || c.snippet))
  if (!valid.length) return null
  return (
    <details className="citations">
      <summary>
        <BookOpen size={16} />
        View sources ({valid.length})
      </summary>
      <div className="row wrap">
        {valid.map((c, i) => {
          const doc = library.list.find(
            (d) => d.vectorNamespace && d.vectorNamespace === c.namespace,
          )
          return (
            <button
              key={i}
              className="btn"
              title={c.snippet}
              onClick={() => inspect({ doc, citation: c, index: c.sourceId || i + 1 })}
            >
              <span className="cut">
                {c.sourceId || i + 1}. {doc?.fileName || c.filename || 'Source excerpt'}
              </span>
              {c.page &&
                c.page !== 'N/A' &&
                doc?.fileType === 'application/pdf' &&
                ' · p. ' + c.page}
            </button>
          )
        })}
      </div>
    </details>
  )
}
export { Download, RotateCw }
