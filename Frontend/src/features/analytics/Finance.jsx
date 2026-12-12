import { useEffect, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { ChartColumn, Download, Files, FolderOpen, Play, Upload } from 'lucide-react'
import { LinearProgress } from '@mui/material'
import { analysis } from '../../utils/api'
import { titles, useWorkspace } from '../../components/layout/AppShell'
import { Empty, Loading, PageHeader, Problem, date, save } from '../../components/ui/Controls'
import { Citations, FilePicker } from '../documents/FileControls'
import { Prose } from '../chat/Message'
import Results from './Results'
import Export from '../../components/ExportReports'
const workflows = {
  analytics: {
    kpi_extraction: 'Key financial metrics',
    trend_analysis: 'Trends by reporting period',
    financial_ratios: 'Financial ratios',
    risk_analysis: 'Risk analysis',
    swot_analysis: 'SWOT analysis',
    explain_mode: 'Explain a concept',
    audit: 'Structured financial audit',
  },
  compare: {
    multi_document_comparison: 'Document comparison',
    company_comparison: 'Company comparison',
  },
  reports: { report_generator: 'Financial report', executive_summary: 'Executive summary' },
}
const descriptions = {
  analytics: 'Explore metrics extracted from your documents.',
  compare: 'Compare performance, periods and discrepancies across sources.',
  reports: 'Create a report from ready documents and revisit saved analyses.',
}
export default function Finance({ mode }) {
  const [params] = useSearchParams(),
    go = useNavigate(),
    { library, history, openChat, upload, inspect } = useWorkspace()
  const [ids, select] = useState(params.get('docs')?.split(',') || []),
    [picker, pick] = useState(false)
  const [type, choose] = useState(Object.keys(workflows[mode])[0]),
    [question, set] = useState('')
  const [busy, wait] = useState(false),
    [error, fail] = useState(),
    [result, update] = useState()
  const request = useRef()
  useEffect(() => () => request.current?.abort(), [])
  const ready = library.list.filter((d) => d.status === 'processed'),
    files = ready.filter((d) => ids.includes(d._id))
  const enough = files.length >= (mode === 'compare' ? 2 : 1)
  const reports = history.list.filter((c) => c.featureUsed in workflows.reports)
  const title = workflows[mode][type]
  async function run() {
    if (busy || !enough) return
    update(null)
    fail(null)
    wait(true)
    const a = new AbortController()
    request.current = a
    const documentIds = files.map((d) => d._id)
    try {
      if (type === 'audit') {
        const { data } = await analysis.audit(documentIds, a.signal)
        if (!data || data.error || data.parse_error) {
          update({})
          return
        }
        const insights = Object.entries(data)
          .filter(([, v]) => Number.isFinite(v))
          .map(([key, value]) => ({
            name: key.replaceAll('_', ' '),
            value,
            period: data.period,
            currency: key.endsWith('_pct') ? '%' : data.currency,
          }))
        update({ insights, answer: data.company || '', audit: data })
      } else {
        const output = await analysis.run(
          { documentIds, analysisType: type, question, saveReport: mode === 'reports' },
          a.signal,
        )
        update(output)
        history.refresh()
      }
      library.refresh()
    } catch (e) {
      if (!a.signal.aborted) fail(e)
    } finally {
      wait(false)
    }
  }
  return (
    <div className="page">
      <PageHeader title={titles[mode]} description={descriptions[mode]}>
        <button className="btn" onClick={() => upload()}>
          <Upload />
          Upload documents
        </button>
      </PageHeader>
      {library.loading ? (
        <Loading />
      ) : !ready.length ? (
        <Empty icon={FolderOpen} title="No ready documents">
          <p>Upload a document or check processing in your library.</p>
          <button className="btn" onClick={() => go('/documents')}>
            Open library
          </button>
        </Empty>
      ) : (
        <section className="panel stack">
          <div className="row wrap">
            <button className="btn" disabled={busy} onClick={() => pick(true)}>
              <Files />
              {files.length ? files.length + ' selected' : 'Choose documents'}
            </button>
            <select
              aria-label="Analysis type"
              disabled={busy}
              value={type}
              onChange={(e) => {
                choose(e.target.value)
                update(null)
              }}
            >
              {Object.entries(workflows[mode]).map(([v, label]) => (
                <option key={v} value={v}>
                  {label}
                </option>
              ))}
            </select>
          </div>
          {files.length > 0 && (
            <div className="row wrap">
              {files.map((doc) => (
                <button className="tag" onClick={() => inspect({ doc })} key={doc._id}>
                  <span className="cut">{doc.fileName}</span>
                </button>
              ))}
            </div>
          )}
          {type !== 'audit' && (
            <label>
              Focus or reporting periods (optional)
              <input
                placeholder="Specify a metric, period or question"
                disabled={busy}
                value={question}
                onChange={(e) => {
                  set(e.target.value)
                  update(null)
                }}
              />
            </label>
          )}
          <div className="row wrap end">
            {!enough && (
              <small className="grow">
                Choose {mode === 'compare' ? 'at least two documents' : 'a document'} to continue.
              </small>
            )}
            {busy ? (
              <button className="btn" onClick={() => request.current.abort()}>
                Cancel request
              </button>
            ) : (
              <button disabled={!enough} className="btn primary" onClick={run}>
                <Play />
                {mode === 'reports' ? 'Generate and save report' : 'Run analysis'}
              </button>
            )}
          </div>
          {busy && (
            <div role="status">
              Analyzing selected documents…
              <LinearProgress />
            </div>
          )}
          {error && <Problem error={error} retry={run} />}
        </section>
      )}
      {result ? (
        <>
          <header className="row wrap">
            <h2 className="grow">{title}</h2>
            {result.answer && (
              <Export
                conversationTitle={title}
                messages={[
                  { role: 'assistant', content: result.answer, citations: result.citations },
                ]}
              />
            )}
            <button
              className="btn"
              onClick={() =>
                save(
                  new Blob([JSON.stringify(result, null, 2)], { type: 'application/json' }),
                  type + '.json',
                )
              }
            >
              <Download />
              JSON
            </button>
          </header>
          {mode === 'reports' && (
            <p role="status">
              {result.reportId
                ? 'Saved in Reports.'
                : 'No sources returned. This result was not saved.'}
            </p>
          )}
          <p className="small">
            AI extraction can be incomplete. Check values and units against the selected originals.
          </p>
          <Results result={result} financial={mode === 'analytics'} />
          {result.answer && <Prose text={result.answer} />}
          <Citations citations={result.citations} />
        </>
      ) : (
        mode !== 'reports' &&
        ready.length > 0 &&
        !busy && (
          <Empty icon={ChartColumn} title="No analysis yet">
            <p>Run an analysis to see available findings, charts and sources.</p>
          </Empty>
        )
      )}
      {mode === 'reports' && (
        <section className="stack">
          <h2>Saved reports</h2>
          {reports.length ? (
            reports.map((c) => (
              <button key={c._id} className="row panel" onClick={() => openChat(c._id)}>
                <span className="cut grow text-left">{c.title}</span>
                <small>{date(c.createdAt)}</small>
              </button>
            ))
          ) : (
            <p>No saved reports yet.</p>
          )}
        </section>
      )}
      {picker && (
        <FilePicker
          selected={ids}
          close={() => pick(false)}
          apply={(values) => {
            select(values)
            update(null)
          }}
        />
      )}
    </div>
  )
}
