import { useEffect, useRef, useState } from 'react'
import { LinearProgress } from '@mui/material'
import { UploadCloud, X, Plus } from 'lucide-react'
import { Modal, Problem, Icon } from '../../components/ui/Controls'
import { useWorkspace } from '../../components/layout/AppShell'
import { docs } from '../../utils/api'
import { accept, category, FileIcon, bytes } from './FileControls'
export default function Upload({ options, close }) {
  const { library, create } = useWorkspace()
  const field = useRef(),
    target = useRef(options.conversationId),
    controller = useRef()
  const [files, set] = useState([]),
    [error, fail] = useState(),
    [busy, wait] = useState(false),
    [progress, update] = useState()
  function add(list) {
    const next = [...files],
      errors = []
    for (const f of list) {
      if (!category(f.name)) errors.push('Unsupported format')
      else if (!f.size || f.size > 50 * 1024 * 1024)
        errors.push('Files must be nonempty and at most 50 MB')
      else if (
        next.some(
          (x) => x.name === f.name && x.size === f.size && x.lastModified === f.lastModified,
        )
      )
        errors.push('Already selected')
      else if (next.length >= 10) errors.push('Choose up to 10 files')
      else next.push(f)
    }
    set(next)
    fail([...new Set(errors)].join('. '))
  }
  useEffect(() => {
    if (options.dropped) add(options.dropped)
    return () => controller.current?.abort()
  }, [])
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
            <button className="btn primary" disabled={!files.length} onClick={submit}>
              <Plus />
              Upload {files.length || ''}
            </button>
          )}
        </div>
      </div>
    </Modal>
  )
}
