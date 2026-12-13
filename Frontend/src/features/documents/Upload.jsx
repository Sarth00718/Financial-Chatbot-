import { useEffect, useRef, useState } from 'react'
import { LinearProgress } from '@mui/material'
import { Check, Link2, RotateCw, UploadCloud, X, Plus } from 'lucide-react'
import toast from 'react-hot-toast'
import { Modal, Problem, Icon } from '../../components/ui/Controls'
import { useWorkspace } from '../../components/layout/AppShell'
import { docs, chats, errorText } from '../../utils/api'
import { accept, category, FileIcon, Status, bytes } from './FileControls'

async function sha256Hex(file) {
  if (!window.crypto?.subtle) return ''
  const buf = await file.arrayBuffer()
  const digest = await window.crypto.subtle.digest('SHA-256', buf)
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('')
}

export default function Upload({ options, close }) {
  const { library, create } = useWorkspace()
  const field = useRef(),
    target = useRef(options.conversationId),
    controller = useRef()
  const [files, set] = useState([]),
    [duplicates, setDuplicates] = useState([]),
    [checking, setChecking] = useState(false),
    [actionId, setActionId] = useState(null),
    [error, fail] = useState(),
    [busy, wait] = useState(false),
    [progress, update] = useState()

  async function add(list) {
    const candidates = [],
      errors = []
    for (const f of list) {
      if (!category(f.name)) errors.push('Unsupported format')
      else if (!f.size || f.size > 50 * 1024 * 1024)
        errors.push('Files must be nonempty and at most 50 MB')
      else if (files.some((x) => x.name === f.name && x.size === f.size))
        errors.push('Already selected')
      else if (files.length + candidates.length >= 10) errors.push('Choose up to 10 files')
      else candidates.push(f)
    }

    fail([...new Set(errors)].join('. '))
    if (!candidates.length) return

    setChecking(true)
    try {
      const descriptors = await Promise.all(
        candidates.map(async (f) => ({
          file: f,
          fileName: f.name,
          fileSize: f.size,
          fileHash: await sha256Hex(f),
        })),
      )

      const { matches = [] } = await docs.checkDuplicates(
        descriptors.map(({ fileName, fileSize, fileHash }) => ({ fileName, fileSize, fileHash })),
      )
      const byKey = new Map(matches.map((m) => [m.clientKey, m.document]))

      const fresh = []
      const matched = []
      for (const d of descriptors) {
        const key = `${d.fileName}:${d.fileSize}:${d.fileHash || ''}`
        const existing =
          byKey.get(key) ||
          library.list.find(
            (doc) =>
              (d.fileHash && doc.fileHash === d.fileHash) ||
              (doc.fileName === d.fileName && doc.fileSize === d.fileSize),
          )
        if (existing) matched.push({ file: d.file, existing })
        else fresh.push(d.file)
      }

      if (fresh.length) set((prev) => [...prev, ...fresh])
      if (matched.length) {
        setDuplicates((prev) => {
          const seen = new Set(prev.map((p) => p.existing._id))
          return [...prev, ...matched.filter((m) => !seen.has(m.existing._id))]
        })
      }
    } catch (e) {
      fail(e)
    } finally {
      setChecking(false)
    }
  }

  useEffect(() => {
    if (options.dropped) add(options.dropped)
    return () => controller.current?.abort()
  }, [])

  async function attachExisting(existing) {
    if (actionId) return
    setActionId(existing._id)
    try {
      target.current ??= await create(existing.fileName, options.mode, options.selected)
      const nextIds = [...new Set([...(options.selected || []), existing._id])]
      await chats.update(target.current, { sourceIds: nextIds })
      options.onUploaded?.(target.current, [existing])
      toast.success(`Attached "${existing.fileName}" to chat`)
      setDuplicates((prev) => prev.filter((d) => d.existing._id !== existing._id))
      if (!files.length && duplicates.length <= 1) close()
    } catch (e) {
      toast.error(errorText(e))
    } finally {
      setActionId(null)
    }
  }

  async function retryExisting(existing) {
    if (actionId) return
    setActionId(existing._id)
    try {
      await docs.retry(existing._id)
      await library.refresh()
      const updated = { ...existing, status: 'processing' }
      toast.success(`Retrying "${existing.fileName}"`)
      if (options.onUploaded) {
        target.current ??= await create(existing.fileName, options.mode, options.selected)
        options.onUploaded(target.current, [updated])
      }
      setDuplicates((prev) =>
        prev.map((d) => (d.existing._id === existing._id ? { ...d, existing: updated } : d)),
      )
    } catch (e) {
      toast.error(errorText(e))
    } finally {
      setActionId(null)
    }
  }

  async function submit() {
    if (busy || !files.length) return
    if ((options.selected?.length || 0) + files.length > 10)
      return fail('A chat supports up to ten selected documents.')
    wait(true)
    fail(null)
    update(null)
    controller.current = new AbortController()
    try {
      target.current ??= await create(files[0].name, options.mode, options.selected)
      const added = await docs.upload(target.current, files, update, controller.current.signal)
      await library.refresh()
      if (controller.current.signal.aborted) return
      options.onUploaded?.(target.current, added)
      const reused = added.filter((d) => d.reused).length
      if (reused) toast.success(`Attached ${reused} existing document(s) from your library`)
      close()
    } catch (e) {
      fail(e)
      wait(false)
      library.refresh()
    }
  }

  return (
    <Modal title="Upload documents" size="sm" close={busy ? undefined : close}>
      <div className="stack">
        <input
          type="file"
          hidden
          ref={field}
          multiple
          accept={accept}
          onChange={(e) => {
            add([...e.target.files])
            e.target.value = ''
          }}
        />
        {!busy && (
          <button
            className="dropArea"
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault()
              add(e.dataTransfer.files)
            }}
            onClick={() => field.current.click()}
          >
            <UploadCloud size={30} />
            <strong>Drop files here or browse files</strong>
            <small>Up to 10 files · 50 MB each</small>
          </button>
        )}
        <p className="small">PDF, Excel (XLSX, XLS), CSV, TXT, PNG or JPEG</p>

        {checking && (
          <div role="status" className="small">
            Checking for existing documents…
            <LinearProgress />
          </div>
        )}

        {duplicates.length > 0 && (
          <div className="panel stack" style={{ padding: 12 }}>
            <strong style={{ fontSize: 13 }}>Already in your library</strong>
            {duplicates.map(({ existing }) => {
              const alreadySelected = options.selected?.includes(existing._id)
              const working = actionId === existing._id
              return (
                <div key={existing._id} className="row" style={{ gap: 8 }}>
                  <FileIcon name={existing.fileName} />
                  <div className="grow" style={{ minWidth: 0 }}>
                    <div className="cut" title={existing.fileName} style={{ fontSize: 13 }}>
                      {existing.fileName}
                    </div>
                    <div className="row" style={{ gap: 6, marginTop: 2 }}>
                      <Status doc={existing} />
                      <small>{bytes(existing.fileSize)}</small>
                    </div>
                  </div>
                  {existing.status === 'failed' ? (
                    <button
                      type="button"
                      className="btn"
                      disabled={working}
                      onClick={() => retryExisting(existing)}
                    >
                      <RotateCw size={14} />
                      {working ? 'Retrying…' : 'Retry'}
                    </button>
                  ) : options.onUploaded ? (
                    alreadySelected ? (
                      <span className="row small" style={{ color: 'var(--brand)' }}>
                        <Check size={14} />
                        Attached
                      </span>
                    ) : (
                      <button
                        type="button"
                        className="btn primary"
                        disabled={working}
                        onClick={() => attachExisting(existing)}
                      >
                        <Link2 size={14} />
                        {working ? 'Attaching…' : 'Attach to chat'}
                      </button>
                    )
                  ) : null}
                  <Icon
                    label={'Dismiss ' + existing.fileName}
                    icon={X}
                    onClick={() =>
                      setDuplicates((prev) => prev.filter((d) => d.existing._id !== existing._id))
                    }
                  />
                </div>
              )
            })}
          </div>
        )}

        {files.map((f, i) => (
          <div key={i} className="row">
            <FileIcon name={f.name} />
            <span className="cut grow" title={f.name}>
              {f.name}
            </span>
            <small>{bytes(f.size)}</small>
            {!busy && (
              <Icon
                label={'Remove ' + f.name}
                icon={X}
                onClick={() => set(files.filter((x) => x !== f))}
              />
            )}
          </div>
        ))}
        {busy && (
          <div role="status">
            {progress === 100
              ? 'Saving documents…'
              : 'Uploading ' + (progress ? progress + '%' : '…')}
            <LinearProgress
              variant={progress && progress < 100 ? 'determinate' : 'indeterminate'}
              value={progress || 0}
            />
          </div>
        )}
        {error && <Problem error={error} retry={typeof error === 'string' ? null : submit} />}
        <div className="row end">
          {busy ? (
            <button className="btn" onClick={() => controller.current.abort()}>
              Cancel upload
            </button>
          ) : (
            <button className="btn primary" disabled={!files.length || checking} onClick={submit}>
              <Plus />
              Upload {files.length || ''}
            </button>
          )}
        </div>
      </div>
    </Modal>
  )
}
