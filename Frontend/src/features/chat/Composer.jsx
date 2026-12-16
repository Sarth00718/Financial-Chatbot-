import { useLayoutEffect, useRef, useState, useEffect } from 'react'
import {
  ArrowUp,
  ArrowUpRight,
  BookOpen,
  Calculator,
  ChartNoAxesCombined,
  FileText,
  GitCompare,
  Landmark,
  Mic,
  Paperclip,
  Square,
  Sparkles,
  TableProperties,
  X,
} from 'lucide-react'
import toast from 'react-hot-toast'
import { Dropdown, Icon } from '../../components/ui/Controls'
import { useWorkspace } from '../../components/layout/AppShell'
import { Status } from '../documents/FileControls'
const prompts = [
  [
    FileText,
    'Summarize a financial report',
    'Summarize this financial report. Highlight performance, risks and key changes.',
    'emerald',
  ],
  [
    ChartNoAxesCombined,
    'Analyze revenue and profitability',
    'Analyze revenue and profitability across the available reporting periods.',
    'blue',
  ],
  [
    Calculator,
    'Calculate financial ratios',
    'Calculate financial ratios and show the formulas and source figures.',
    'purple',
  ],
  [
    GitCompare,
    'Compare annual reports',
    'Compare the annual reports and explain the largest changes.',
    'orange',
  ],
  [
    Landmark,
    'Analyze a bank statement',
    'Analyze my bank statement and group recurring expenses.',
    'emerald',
  ],
  [
    TableProperties,
    'Understand a balance sheet',
    'Explain the balance sheet, including assets, liabilities and equity.',
    'blue',
  ],
]
export function Welcome() {
  return (
    <header>
      <div className="heroMarkWrap">
        <div className="heroGlow" aria-hidden="true" />
        <img className="heroMark" src="/logo.svg" alt="" />
      </div>
      <h1>What would you like to analyze?</h1>
      <p>Upload your financial documents, ask questions and uncover meaningful insights.</p>
    </header>
  )
}
export function Prompts({ fill }) {
  return (
    <div className="prompts">
      {prompts.map(([I, title, prompt, accent]) => (
        <button key={title} className={'promptCard ' + accent} onClick={() => fill(prompt)}>
          <span className={'accentBadge ' + accent}>
            <I size={17} />
          </span>
          <span className="grow">{title}</span>
          <ArrowUpRight className="promptArrow" size={15} />
        </button>
      ))}
    </div>
  )
}
export function ModelSelector() {
  const { models, provider, choose } = useWorkspace()
  if (!models.length) return <small>AI model unavailable</small>
  return (
    <Dropdown
      label="AI model"
      icon={Sparkles}
      items={[
        ['Automatic', () => choose('auto'), null, provider === 'auto'],
        ...models.map((m) => [
          m.label + ' · ' + m.model,
          () => choose(m.id),
          null,
          m.id === provider,
        ]),
      ]}
    >
      {models.find((m) => m.id === provider)?.label ||
        (provider === 'auto' ? 'Auto' : 'Unavailable')}
    </Dropdown>
  )
}
function Voice({ setInput }) {
  const Speech = window.SpeechRecognition || window.webkitSpeechRecognition
  const ref = useRef(),
    [on, set] = useState(false)
  useEffect(() => () => ref.current?.abort(), [])
  if (!Speech) return null
  function start() {
    if (on) return ref.current.stop()
    const mic = new Speech()
    ref.current = mic
    mic.onresult = (e) => setInput((v) => (v + ' ' + e.results[0][0].transcript).trim())
    mic.onerror = (e) => {
      if (e.error !== 'aborted') toast.error('Dictation unavailable. Check microphone permission.')
    }
    mic.onend = () => set(false)
    mic.start()
    set(true)
  }
  return (
    <Icon
      label={on ? 'Stop dictation' : 'Dictate question'}
      icon={Mic}
      aria-pressed={on}
      onClick={start}
    />
  )
}
export default function Composer({
  field,
  input,
  setInput,
  send,
  cancel,
  files,
  remove,
  preview,
  attach,
  busy,
  blocked,
  pick,
  mode,
}) {
  const [drag, setDrag] = useState(false)
  useLayoutEffect(() => {
    const el = field.current
    el.style.height = 'auto'
    el.style.height = el.scrollHeight + 'px'
  }, [input, field])
  return (
    <div
      className={'composer ' + (drag ? 'drag' : '')}
      onDragOver={(e) => {
        e.preventDefault()
        setDrag(true)
      }}
      onDragLeave={() => setDrag(false)}
      onDrop={(e) => {
        e.preventDefault()
        setDrag(false)
        if (!busy) attach([...e.dataTransfer.files])
      }}
    >
      {!!files.length && (
        <div className="row chips">
          {files.map((doc) => (
            <div className="row chip" key={doc._id}>
              <button className="cut" title={doc.fileName} onClick={() => preview(doc)}>
                {doc.fileName}
              </button>
              <Status doc={doc} />
              <Icon
                disabled={busy}
                icon={X}
                label={'Detach ' + doc.fileName}
                onClick={() => remove(doc._id)}
              />
            </div>
          ))}
        </div>
      )}
      <textarea
        aria-label="Message"
        maxLength={4000}
        rows={1}
        placeholder={
          drag ? 'Drop documents here' : 'Ask anything about your financial documents...'
        }
        ref={field}
        value={input}
        onChange={(e) => setInput(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault()
            if (!busy) send()
          }
        }}
      />
      {blocked && (
        <p className="small" role="status">
          {blocked}
        </p>
      )}
      {mode === 'General_Conversation' && files.length > 0 && (
        <p className="small">General conversation does not use documents.</p>
      )}
      <div className="row toolbar">
        <Dropdown
          label="Attach files"
          disabled={busy}
          icon={Paperclip}
          className="attach"
          items={[
            ['Upload from device', () => attach(), Paperclip],
            ['Choose from library', pick, BookOpen],
          ]}
        >
          <span>Attach</span>
        </Dropdown>
        <ModelSelector />
        <div className="grow" />
        <Voice setInput={setInput} />
        {busy ? (
          <Icon label="Stop generation" icon={Square} className="orange send" onClick={cancel} />
        ) : (
          <Icon
            icon={ArrowUp}
            className="primary send"
            label={blocked || (!input.trim() ? 'Enter a question to send' : 'Send message')}
            disabled={!input.trim() || !!blocked}
            onClick={() => send()}
          />
        )}
      </div>
    </div>
  )
}
