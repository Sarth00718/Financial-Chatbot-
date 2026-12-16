import { lazy, Suspense, useState } from 'react'
import Markdown from 'react-markdown'
import gfm from 'remark-gfm'
import math from 'remark-math'
import katex from 'rehype-katex'
import 'katex/dist/katex.min.css'
import { Copy, Eye, Pencil, RefreshCw, Repeat2, ThumbsDown, ThumbsUp, Volume2 } from 'lucide-react'
import toast from 'react-hot-toast'
import { chats, errorText } from '../../utils/api'
import { Icon } from '../../components/ui/Controls'
import { useWorkspace } from '../../components/layout/AppShell'
import { Citations, FileIcon } from '../documents/FileControls'
import Export from '../../components/ExportReports'
const Results = lazy(() => import('../analytics/Results'))
export function Prose({ text }) {
  return (
    <div className="prose">
      <Markdown
        remarkPlugins={[gfm, [math, { singleDollarTextMath: false }]]}
        rehypePlugins={[katex]}
        components={{
          img: () => null,
          table: (props) => (
            <div className="tableWrap">
              <table>{props.children}</table>
            </div>
          ),
          a: ({ href, children }) => (
            <a href={href} target="_blank" rel="noreferrer">
              {children}
            </a>
          ),
        }}
      >
        {text}
      </Markdown>
    </div>
  )
}
function cleanResponseText(raw) {
  if (typeof raw !== 'string') return ''
  return raw
    .replace(
      /^(?:Visualizations|Insights|Sources|Documents|General|Metadata)\s*:?\s*(?:\[\s*\]|\{\s*\})\s*$/gim,
      '',
    )
    .replace(
      /^"(?:visualizations|insights|documents|general|metadata|citations)"\s*:\s*(?:\[\s*\]|\{\s*\}),?\s*$/gim,
      '',
    )
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

function hasValidInsights(insights) {
  if (Array.isArray(insights)) return insights.length > 0
  if (insights && typeof insights === 'object') {
    return Object.values(insights).some((v) =>
      Array.isArray(v) ? v.length > 0 : Boolean(typeof v === 'string' ? v.trim() : v),
    )
  }
  return false
}

function filterValidCharts(charts) {
  if (!Array.isArray(charts)) return []
  return charts.filter(
    (c) =>
      c &&
      Array.isArray(c.xAxis) &&
      c.xAxis.length > 0 &&
      Array.isArray(c.series) &&
      c.series.some(
        (s) =>
          Array.isArray(s?.data) &&
          s.data.length === c.xAxis.length &&
          s.data.some(Number.isFinite),
      ),
  )
}

export default function Message({ message: m, fill, resend, disabled }) {
  const mine = m.role === 'user'
  const { library, inspect } = useWorkspace()
  const [rating, set] = useState(m.feedback),
    [saving, wait] = useState(false)
  const attachments = mine
    ? (m.sourceDocuments || []).map((item) => {
        const id = typeof item === 'string' ? item : item?._id
        const fromLibrary = library.list.find((d) => d._id === id)
        const doc = fromLibrary || (item && typeof item === 'object' && item.fileName ? item : null)
        return { id: id || doc?.fileName, doc }
      })
    : []
  let text = m.content || '',
    charts = m.visualizationsData || [],
    insights = m.insightsData
  if (!mine && text.trim().startsWith('{')) {
    try {
      const data = JSON.parse(text)
      if (typeof data.answer === 'string') text = data.answer
      charts = data.visualizations || charts
      insights = data.insights || insights
    } catch {
      /* Unstructured Markdown */
    }
  }
  if (!mine) text = cleanResponseText(text)
  charts = filterValidCharts(charts)
  const validCitations = (m.citations || []).filter(
    (c) => c && (c.filename || c.source || c.snippet),
  )
  async function rate(v) {
    const next = v === rating ? null : v
    wait(true)
    try {
      await chats.rate(m._id, next)
      set(next)
      toast.success(next ? 'Feedback saved' : 'Feedback removed')
    } catch (e) {
      toast.error(errorText(e))
    } finally {
      wait(false)
    }
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText(text)
      toast.success('Copied')
    } catch {
      toast.error('Clipboard unavailable. Select the text to copy.')
    }
  }
  function speech() {
    const s = window.speechSynthesis
    if (s.speaking) s.cancel()
    else s.speak(new SpeechSynthesisUtterance(text))
  }
  return (
    <article className={mine ? 'mine' : 'assistant'}>
      {mine ? (
        <>
          {attachments.length > 0 && (
            <div className="attachments" aria-label="Attached documents">
              {attachments.map(({ id, doc }) => {
                const ext = doc?.fileName?.includes('.')
                  ? doc.fileName.split('.').pop().toUpperCase()
                  : ''
                return doc ? (
                  <button
                    key={id}
                    type="button"
                    className="row attachment"
                    aria-label={'Preview ' + doc.fileName}
                    title={'Preview ' + doc.fileName}
                    onClick={() => inspect({ doc })}
                  >
                    <FileIcon name={doc.fileName} />
                    <span className="cut">{doc.fileName}</span>
                    {ext && <span className="ext">{ext}</span>}
                    <Eye className="previewIcon" size={13} aria-hidden="true" />
                  </button>
                ) : (
                  <span key={id} className="row attachment muted">
                    <FileIcon name="document" />
                    <span>Unavailable document</span>
                  </span>
                )
              })}
            </div>
          )}
          <div className="bubble">{text}</div>
        </>
      ) : (
        <>
          <div className="row byline">
            <span className="bylineBadge">
              <img width="18" height="18" src="/logo.svg" alt="" />
            </span>
            <span>FinChat AI</span>
          </div>
          <Prose text={text} />
          {(charts.length > 0 || hasValidInsights(insights)) && (
            <Suspense fallback={null}>
              <Results
                result={{
                  visualizations: charts,
                  insights: hasValidInsights(insights) ? insights : [],
                  citations: validCitations,
                }}
              />
            </Suspense>
          )}
          <Citations citations={validCitations} />
        </>
      )}
      <div className="row wrap actions">
        <Icon label="Copy" icon={Copy} onClick={copy} />
        {mine ? (
          <>
            <Icon icon={Pencil} label="Edit as a new question" onClick={() => fill(text)} />
            <Icon label="Resubmit" disabled={disabled} icon={Repeat2} onClick={resend} />
          </>
        ) : (
          <>
            <Icon
              label="Regenerate as a new turn"
              icon={RefreshCw}
              onClick={resend}
              disabled={disabled}
            />
            <Icon
              label="Helpful"
              className={rating === 'up' ? 'rateUp' : ''}
              aria-pressed={rating === 'up'}
              disabled={saving}
              icon={ThumbsUp}
              onClick={() => rate('up')}
            />
            <Icon
              label="Not helpful"
              className={rating === 'down' ? 'rateDown' : ''}
              aria-pressed={rating === 'down'}
              disabled={saving}
              icon={ThumbsDown}
              onClick={() => rate('down')}
            />
            {window.speechSynthesis && (
              <Icon icon={Volume2} label="Read aloud or stop" onClick={speech} />
            )}
            <Export messages={[{ ...m, content: text }]} conversationTitle="FinChat response" />
          </>
        )}
      </div>
    </article>
  )
}
