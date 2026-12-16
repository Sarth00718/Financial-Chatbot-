import { useState } from 'react'
import {
  ResponsiveContainer,
  ComposedChart,
  CartesianGrid,
  XAxis,
  YAxis,
  Tooltip,
  Legend,
  Bar,
  Line,
  Area,
} from 'recharts'
import { Citations } from '../documents/FileControls'
import { Pager, SearchInput } from '../../components/ui/Controls'
import { chartPalette } from '../../theme/muiTheme'
import './finance.css'
function display(value) {
  if (value == null || value === '' || /^n\/a$/i.test(value)) return 'Not available'
  if (Array.isArray(value)) return value.map(display).join(' · ')
  if (typeof value === 'object')
    return Object.entries(value)
      .map(([k, v]) => k.replaceAll('_', ' ') + ' — ' + display(v))
      .join(' · ')
  return String(value)
}
function metricSources(i, citations = []) {
  if (i.sourceId) return citations.filter((c) => c.sourceId === i.sourceId)
  const page = String(i.page ?? '').match(/^(?:page\s*)?(\d+)$/i)?.[1]
  if (!i.filename && !page) return []
  const found = citations.filter(
    (c) => (!page || c.page === page) && (!i.filename || c.filename === i.filename),
  )
  return new Set(found.map((c) => c.namespace)).size === 1 ? found : []
}
function number(n, label) {
  return new Intl.NumberFormat(/INR|₹|crore|lakh/i.test(label) ? 'en-IN' : 'en-US', {
    maximumFractionDigits: 8,
  }).format(n)
}
const colors = chartPalette
const metricTones = ['emerald', 'blue', 'purple', 'orange']
function Chart({ chart }) {
  const { title, type, xAxis, series } = chart || {}
  if (!Array.isArray(xAxis) || !Array.isArray(series) || !xAxis.length) return null
  const valid = series.filter(
    (s) => Array.isArray(s?.data) && s.data.length === xAxis.length && s.data.some(Number.isFinite),
  )
  if (!valid.length) return null
  const rows = xAxis.map((label, i) => ({
    label: display(label),
    ...Object.fromEntries(
      valid.map((s, j) => ['v' + j, Number.isFinite(s.data[i]) ? s.data[i] : null]),
    ),
  }))
  const Mark = type === 'line' ? Line : type === 'area' ? Area : Bar
  return (
    <section className="panel stack">
      <h3>{display(title)}</h3>
      <div role="img" aria-label={display(title) + '. Values available in the table below.'}>
        <ResponsiveContainer width="100%" height={280}>
          <ComposedChart data={rows} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
            <CartesianGrid vertical={false} stroke="var(--line)" />
            <XAxis dataKey="label" tick={{ fill: 'var(--sub)', fontSize: 12 }} />
            <YAxis
              width={74}
              tick={{ fill: 'var(--sub)', fontSize: 12 }}
              tickFormatter={(v) => Intl.NumberFormat('en', { notation: 'compact' }).format(v)}
            />
            <Tooltip
              contentStyle={{
                background: 'var(--card)',
                borderColor: 'var(--line)',
                borderRadius: 8,
              }}
              formatter={(v) => number(v, title)}
            />
            <Legend />
            {valid.map((s, j) => (
              <Mark
                key={j}
                name={display(s.name)}
                dataKey={'v' + j}
                fill={colors[j % colors.length]}
                stroke={colors[j % colors.length]}
                fillOpacity={type === 'area' ? 0.18 : 0.92}
                strokeWidth={2.2}
                radius={type === 'bar' || !type ? [6, 6, 0, 0] : undefined}
                isAnimationActive={false}
                maxBarSize={52}
              />
            ))}
          </ComposedChart>
        </ResponsiveContainer>
      </div>
      <details>
        <summary>View values</summary>
        <div className="tableWrap">
          <table>
            <thead>
              <tr>
                <th>Category</th>
                {valid.map((s, j) => (
                  <th key={j} className="num">
                    {display(s.name)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row, i) => (
                <tr key={i}>
                  <td>{row.label}</td>
                  {valid.map((s, j) => (
                    <td className="num" key={j}>
                      {row['v' + j] == null ? 'Not available' : number(row['v' + j], title)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </section>
  )
}
export default function Results({ result, financial = false }) {
  const [period, choose] = useState(''),
    [term, set] = useState(''),
    [page, show] = useState(0)
  const list = Array.isArray(result.insights) ? result.insights.filter((i) => i != null) : []
  const metrics = list.filter((i) => i.name && i.value != null && /[0-9]/.test(String(i.value)))
  const periods = [...new Set(metrics.map((i) => i.period).filter((v) => typeof v === 'string'))]
  const visible = metrics.filter(
    (i) =>
      (!period || i.period === period) && String(i.name).toLowerCase().includes(term.toLowerCase()),
  )
  const notes = list.filter((i) => !metrics.includes(i))
  return (
    <div className="stack results">
      {metrics.length > 0 && (
        <>
          <div className="row wrap">
            <SearchInput
              placeholder="Filter metrics"
              value={term}
              set={(v) => {
                set(v)
                show(0)
              }}
            />
            {periods.length > 0 && (
              <select
                aria-label="Reporting period"
                value={period}
                onChange={(e) => {
                  choose(e.target.value)
                  show(0)
                }}
              >
                <option value="">All reporting periods</option>
                {periods.map((v) => (
                  <option key={v}>{v}</option>
                ))}
              </select>
            )}
          </div>
          <div className="metrics">
            {visible.slice(page * 9, (page + 1) * 9).map((i, n) => (
              <div key={n} className={'panel interactive metric ' + metricTones[n % 4]}>
                <p>{display(i.name)}</p>
                <strong>
                  {typeof i.value === 'number' ? number(i.value, i.currency) : display(i.value)}{' '}
                  {i.currency && display(i.currency)} {i.unit && display(i.unit)}
                </strong>
                <small>
                  {display(i.period)}
                  {i.change != null ? ' · ' + display(i.change) : ''}
                </small>
                {financial && <Citations citations={metricSources(i, result.citations)} />}
              </div>
            ))}
          </div>
          {!visible.length && <p>No matching metrics.</p>}
          <Pager page={page} set={show} pages={Math.ceil(visible.length / 9)} />
        </>
      )}
      {financial && !metrics.length && !result.visualizations?.length && (
        <p>Not available — no structured metrics or chart data returned for this selection.</p>
      )}
      {Array.isArray(result.visualizations) &&
        result.visualizations.map((chart, i) => <Chart key={i} chart={chart} />)}
      {!!notes.length && (
        <details className="panel">
          <summary>Findings ({notes.length})</summary>
          {notes.map((item, i) => (
            <p key={i}>{display(item)}</p>
          ))}
        </details>
      )}
    </div>
  )
}
