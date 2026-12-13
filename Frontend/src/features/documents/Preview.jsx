import { useEffect, useState } from 'react'
import { Drawer } from '@mui/material'
import { Maximize2, Minimize2, ChevronLeft, ChevronRight, ZoomIn, ZoomOut, X } from 'lucide-react'
import { useWorkspace } from '../../components/layout/AppShell'
import { Icon, Loading, Problem } from '../../components/ui/Controls'
import { download, Download, Status, useFileActions } from './FileControls'
import { docs } from '../../utils/api'
function Original({ doc, page, zoom }) {
  const [source, set] = useState(),
    [error, fail] = useState(),
    [version, update] = useState(0)
  const pdf = doc.fileType === 'application/pdf',
    text = doc.fileType.startsWith('text/'),
    image = doc.fileType.startsWith('image/')
  const supported = pdf || text || image
  useEffect(() => {
    if (!supported) return
    let url
    const controller = new AbortController()
    docs
      .file(doc._id, controller.signal)
      .then(async (blob) => {
        const content = text
          ? await blob.slice(0, 500000).text()
          : (url = URL.createObjectURL(new Blob([blob], { type: doc.fileType })))
        if (!controller.signal.aborted) set(content)
        else if (url) URL.revokeObjectURL(url)
      })
      .catch((e) => {
        if (!controller.signal.aborted) fail(e)
      })
    return () => {
      controller.abort()
      if (url) URL.revokeObjectURL(url)
    }
  }, [doc._id, doc.fileType, supported, text, version])
  if (!supported) return <p>Download this file to view the original in its desktop application.</p>
  if (error)
    return (
      <Problem
        error={error}
        retry={() => {
          fail(null)
          update((v) => v + 1)
        }}
      />
    )
  if (source === undefined) return <Loading />
  if (pdf)
    return (
      <iframe
        title={doc.fileName}
        key={page + '-' + zoom}
        src={source + '#page=' + page + '&zoom=' + zoom + '&toolbar=0'}
      />
    )
  return (
    <div className="original">
      {image ? (
        <img src={source} alt={doc.fileName} style={{ maxWidth: 'none', width: zoom + '%' }} />
      ) : (
        <pre style={{ fontSize: zoom + '%' }}>
          {source}
          {source.length >= 500000 ? '\nPreview truncated. Download for the full file.' : ''}
        </pre>
      )}
    </div>
  )
}
export default function Preview({ data, drawer, close }) {
  const { doc: original, citation: c, index } = data
  const { library } = useWorkspace()
  const doc = library.list.find((d) => d._id === original?._id) || original
  const [full, toggle] = useState(false),
    [zoom, setZoom] = useState(100),
    [page, go] = useState(1)
  const a = useFileActions(doc)
  const pdf = doc?.fileType === 'application/pdf'
  useEffect(() => {
    go(Number(c?.page) || 1)
    setZoom(100)
  }, [data, c])
  useEffect(() => {
    function key(e) {
      if (e.key === 'Escape' && !drawer && !full) close()
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [drawer, full, close])
  const panel = (
    <aside className={'preview stack ' + (full ? 'expanded' : '')} aria-label="Source preview">
      <header className="row">
        <strong className="grow cut" title={doc?.fileName}>
          {doc?.fileName || c?.filename || 'Source'}
        </strong>
        {doc && <Icon icon={Download} label="Download" onClick={() => download(doc)} />}
        <Icon
          icon={full ? Minimize2 : Maximize2}
          label={full ? 'Restore' : 'Fullscreen'}
          onClick={() => toggle(!full)}
        />
        <Icon label="Close preview" icon={X} onClick={close} />
      </header>
      {c && (
        <div className="excerpt">
          <strong>
            Source {index}
            {c?.sheet && ' · ' + c.sheet}
            {pdf && Number(c.page) ? ' · Page ' + c.page : ''}
          </strong>
          <p>{c.snippet}</p>
        </div>
      )}
      {!doc ? (
        <p>Original file unavailable.</p>
      ) : (
        <>
          <div className="row wrap">
            <Status doc={doc} />
            {a.retry && (
              <button
                className="btn"
                onClick={() => {
                  a.retry()
                  close()
                }}
              >
                Retry
              </button>
            )}
            {pdf && (
              <div className="row">
                <Icon
                  icon={ChevronLeft}
                  label="Previous page"
                  disabled={page <= 1}
                  onClick={() => go(page - 1)}
                />
                {page}
                {doc.pageCount ? ' / ' + doc.pageCount : ''}
                <Icon
                  icon={ChevronRight}
                  label="Next page"
                  disabled={page >= doc.pageCount}
                  onClick={() => go(page + 1)}
                />
              </div>
            )}
            {(pdf || /^(image|text)\//.test(doc.fileType)) && (
              <div className="row">
                <Icon
                  icon={ZoomOut}
                  label="Zoom out"
                  disabled={zoom <= 50}
                  onClick={() => setZoom(zoom - 25)}
                />
                {zoom}%
                <Icon
                  icon={ZoomIn}
                  label="Zoom in"
                  disabled={zoom >= 250}
                  onClick={() => setZoom(zoom + 25)}
                />
              </div>
            )}
          </div>
          <Original key={doc._id} {...{ doc, page, zoom }} />
        </>
      )}
    </aside>
  )
  return drawer || full ? (
    <Drawer open anchor="right" onClose={close}>
      {panel}
    </Drawer>
  ) : (
    panel
  )
}
