import { lazy, Suspense, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useLocation, useSearchParams } from 'react-router-dom'
import { ArrowDown, Ellipsis, Files, SlidersHorizontal, SquarePen } from 'lucide-react'
import toast from 'react-hot-toast'
import { chats, errorText } from '../../utils/api'
import { Dropdown, Icon, Loading, Problem } from '../../components/ui/Controls'
import { Header, ThemeToggle, useWorkspace } from '../../components/layout/AppShell'
import Composer, { Welcome, Prompts } from './Composer'
import { FilePicker } from '../documents/FileControls'
import './chat.css'
const Message = lazy(() => import('./Message'))
const Export = lazy(() => import('../../components/ExportReports'))
const modes = {
  Smart_Chat: 'Smart chat',
  Document_Analysis: 'Document analysis',
  Analytical_Insights: 'Analytical insights',
  General_Conversation: 'General conversation',
}
function ChatHeader({ mode, change, files, pick, messages, busy }) {
  const { current, conversationItems, openChat } = useWorkspace()
  return (
    <Header>
      <strong className="grow cut" title={current?.title}>
        {current?.title || 'New chat'}
      </strong>
      <Dropdown
        icon={SlidersHorizontal}
        label="Chat mode"
        disabled={busy}
        className="mode"
        items={Object.entries(modes).map(([key, name]) => [
          name,
          () => change(key),
          null,
          mode === key,
        ])}
      >
        <span>{modes[mode] || 'Analysis'}</span>
      </Dropdown>
      <button
        className={'control context ' + (files.length ? 'hasFiles' : '')}
        aria-label="Select documents"
        disabled={busy}
        title="Select documents"
        onClick={pick}
      >
        <Files />
        <span>Documents</span>
        <span className="docCount">{files.length || 0}</span>
      </button>
      {messages.length > 0 && (
        <Suspense fallback={null}>
          <Export messages={messages} conversationTitle={current?.title} />
        </Suspense>
      )}
      {current ? (
        <Dropdown
          icon={Ellipsis}
          label="Conversation actions"
          items={[['New chat', () => openChat(), SquarePen], ...conversationItems(current)]}
        />
      ) : (
        <ThemeToggle />
      )}
    </Header>
  )
}
export default function Chat() {
  const { id, current, history, library, change, create, openChat, provider, upload, inspect } =
    useWorkspace()
  const { key } = useLocation(),
    [params] = useSearchParams()
  const [input, setInput] = useState(''),
    [messages, setMessages] = useState([]),
    [mode, setMode] = useState('Smart_Chat'),
    [selected, select] = useState([]),
    [picker, pick] = useState(false)
  const [loading, setLoading] = useState(!!id),
    [loadError, fail] = useState(),
    [generation, setGeneration] = useState(),
    [problem, setProblem] = useState(),
    [reload, retry] = useState(0),
    [below, show] = useState(false)
  const field = useRef(),
    scroll = useRef(),
    stick = useRef(true),
    active = useRef(),
    adopt = useRef()
  const files = library.list.filter((f) => selected.includes(f._id))
  useEffect(() => () => active.current?.abort(), [])
  useLayoutEffect(() => {
    if (id && adopt.current === id) {
      adopt.current = null
      return
    }
    active.current?.abort()
    active.current = null
    stick.current = true
    show(false)
    setGeneration(null)
    setProblem(null)
    setInput('')
    pick(false)
    setMessages([])
    fail(null)
    setLoading(!!id)
    setMode('Smart_Chat')
    select(params.get('docs')?.split(',').filter(Boolean) || [])
    if (!id) return
    const controller = new AbortController()
    chats
      .get(id, controller.signal)
      .then(({ conversation: c, messages: m }) => {
        if (controller.signal.aborted) return
        setMessages(m.filter((x) => x.role !== 'system'))
        setMode(c.featureUsed || 'Smart_Chat')
        select(
          c.selectionSaved
            ? c.sourceIds
            : [...new Set([...(c.sourceIds || []), ...c.documents.map((d) => d._id)])],
        )
      })
      .catch((e) => {
        if (!controller.signal.aborted) fail(e)
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false)
      })
    return () => controller.abort()
  }, [key, reload, id, params])
  useEffect(() => {
    const el = scroll.current
    if (!el?.firstChild) return
    const observer = new ResizeObserver(() => {
      if (stick.current) el.scrollTop = el.scrollHeight
    })
    observer.observe(el.firstChild)
    return () => observer.disconnect()
  }, [loading, messages.length])
  useLayoutEffect(() => {
    if (scroll.current && stick.current) scroll.current.scrollTop = scroll.current.scrollHeight
  }, [messages, generation, problem, loading])
  const empty = !messages.length && !generation && !problem
  function fill(text) {
    setInput(text)
    field.current?.focus()
  }
  async function setFeature(v) {
    if (active.current) return toast.error('Wait for this response to finish.')
    if (!current || (await change(current, { featureUsed: v }))) {
      setMode(v)
      setProblem(null)
    }
  }
  function attach(dropped) {
    upload({
      dropped,
      conversationId: id,
      mode,
      selected,
      onUploaded: (chatId, items) => {
        if (!id) {
          adopt.current = chatId
          openChat(chatId)
        }
        select((old) => [...new Set([...old, ...items.map((d) => d._id)])])
      },
    })
  }
  const blocked =
    mode === 'General_Conversation'
      ? ''
      : selected.length > 10
        ? 'Select at most ten documents.'
        : library.loading && selected.length
          ? 'Loading sources'
          : files.some((d) => d.status !== 'processed')
            ? 'Wait for processing or remove unavailable files.'
            : selected.some((x) => !files.some((f) => f._id === x))
              ? 'A source is missing. Update your document selection.'
              : mode !== 'Smart_Chat' && mode !== 'General_Conversation' && !files.length
                ? 'Select a ready document first.'
                : ''
  async function send(text = input, previous) {
    if (active.current || !text.trim() || blocked) return
    if (text.trim().length > 4000) return toast.error('Limit your question to 4,000 characters.')
    const controller = new AbortController()
    active.current = controller
    const data = previous || {
      content: text.trim(),
      provider,
      documentIds: mode === 'General_Conversation' ? [] : selected,
      requestId: crypto.randomUUID(),
    }
    setInput('')
    setProblem(null)
    stick.current = true
    setGeneration({ status: 'Sending question', text: '', question: data.content })
    try {
      let target = id
      if (!target) {
        target = await create(data.content.slice(0, 70), mode, data.documentIds)
        if (controller.signal.aborted) return
        adopt.current = target
        openChat(target)
      } else if (current?.title === 'New Chat' && !messages.length)
        await change(current, { title: data.content.slice(0, 70) })
      const done = await chats.stream(target, data, controller.signal, (event) => {
        if (active.current !== controller) return
        if (event.userMessage) {
          setMessages((m) => [
            ...m.filter((x) => x._id !== event.userMessage._id),
            event.userMessage,
          ])
        }
        setGeneration(
          (old) =>
            old && {
              ...old,
              question: event.userMessage ? '' : old.question,
              status: event.status || old.status,
              text: event.reset ? '' : old.text + (event.delta || ''),
            },
        )
      })
      if (active.current !== controller) return
      setMessages((m) => [
        ...m.filter((x) => x._id !== done.userMessage._id && x._id !== done.assistantMessage._id),
        done.userMessage,
        done.assistantMessage,
      ])
      setGeneration(null)
      history.refresh()
      library.refresh()
    } catch (err) {
      if (active.current === controller)
        setProblem({
          data,
          error: controller.signal.aborted ? 'Generation stopped.' : errorText(err),
        })
    } finally {
      if (active.current === controller) {
        active.current = null
        setGeneration(null)
      }
    }
  }
  function cancel() {
    active.current?.abort()
  }
  function bottom() {
    stick.current = true
    scroll.current?.scrollTo({
      top: scroll.current.scrollHeight,
      behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
    })
  }
  function updateSelection(nextOrUpdater) {
    select((prev) => {
      const next = typeof nextOrUpdater === 'function' ? nextOrUpdater(prev) : nextOrUpdater
      if (id) chats.update(id, { sourceIds: next }).catch(() => {})
      return next
    })
  }
  const composer = (
    <Composer
      {...{ field, input, setInput, send, cancel, files, attach, blocked, mode }}
      busy={!!generation && !problem}
      remove={(x) => updateSelection((prev) => prev.filter((v) => v !== x))}
      preview={(doc) => inspect({ doc })}
      pick={() => pick(true)}
    />
  )
  return (
    <>
      <ChatHeader
        mode={mode}
        change={setFeature}
        files={files}
        pick={() => pick(true)}
        messages={messages}
        busy={!!generation || loading}
      />
      {loading ? (
        <Loading />
      ) : loadError ? (
        <Problem error={loadError} retry={() => retry((n) => n + 1)} />
      ) : empty ? (
        <section className="welcomeScroll">
          <div className="welcome">
            <Welcome />
            {composer}
            <Prompts fill={fill} />
          </div>
        </section>
      ) : (
        <>
          <section
            ref={scroll}
            className="thread"
            aria-label="Conversation"
            onScroll={(e) => {
              const el = e.currentTarget
              stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 90
              show(!stick.current)
            }}
          >
            <div className="messages">
              <Suspense fallback={<Loading />}>
                {messages.map((message, i) => (
                  <Message
                    key={message._id}
                    message={message}
                    fill={fill}
                    resend={() =>
                      send(
                        message.role === 'user'
                          ? message.content
                          : messages
                              .slice(0, i)
                              .reverse()
                              .find((m) => m.role === 'user')?.content || '',
                      )
                    }
                    disabled={!!active.current || !!blocked}
                  />
                ))}
              </Suspense>
              {generation?.question && <div className="bubble">{generation.question}</div>}
              {generation?.text && <div className="partial">{generation.text}</div>}
              {generation && !problem && (
                <div role="status" className="row small genStatus">
                  <span className="typingDots" aria-hidden="true">
                    <span />
                    <span />
                    <span />
                  </span>
                  {generation.status}…
                </div>
              )}
              {problem && (
                <Problem
                  error={problem.error}
                  retry={
                    blocked
                      ? null
                      : () =>
                          send(
                            problem.data.content,
                            problem.data.provider === provider &&
                              String(problem.data.documentIds) === String(selected)
                              ? problem.data
                              : undefined,
                          )
                  }
                />
              )}
            </div>
          </section>
          <div className="dock">
            {below && (
              <Icon className="jump" label="Scroll to bottom" icon={ArrowDown} onClick={bottom} />
            )}
            {composer}
          </div>
        </>
      )}
      <footer className="disclaimer">
        FinChat AI can make mistakes. Check important figures against the source.
      </footer>
      {picker && (
        <FilePicker
          selected={selected}
          apply={updateSelection}
          close={() => pick(false)}
          add={() => attach()}
        />
      )}
    </>
  )
}
