import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import toast from 'react-hot-toast'
import { useAuth } from '../../contexts/AuthContext'
import { useTheme } from '../../contexts/ThemeContext'
import { useWorkspace } from '../../components/layout/AppShell'
import { analysis, auth, errorText } from '../../utils/api'
import { Loading, PageHeader, Problem, save } from '../../components/ui/Controls'
import { Password, validatePasswords } from '../auth/Auth'
import { ModelSelector } from '../chat/Composer'
import '../analytics/finance.css'
function Usage() {
  const [data, set] = useState(),
    [error, fail] = useState()
  function load() {
    fail(null)
    analysis.usage().then(set).catch(fail)
  }
  useEffect(() => {
    load()
  }, [])
  async function download() {
    try {
      save(
        new Blob([JSON.stringify(await analysis.export(), null, 2)], { type: 'application/json' }),
        'usage.json',
      )
    } catch (e) {
      toast.error(errorText(e))
    }
  }
  return (
    <>
      <PageHeader title="Workspace usage" description="Activity in your account.">
        <button className="btn" onClick={download}>
          Export usage
        </button>
      </PageHeader>
      {error ? (
        <Problem error={error} retry={load} />
      ) : !data ? (
        <Loading />
      ) : (
        <>
          <div className="metrics">
            {Object.entries(data.overview).map(([k, v]) => (
              <div className="metric panel" key={k}>
                <p>{k.replace('total', '')}</p>
                <strong>{v}</strong>
              </div>
            ))}
          </div>
          <div className="panel stack">
            <h3>Conversations by mode</h3>
            {data.featureUsage.map((x) => (
              <div className="row" key={x.feature}>
                <span className="grow">{x.feature?.replaceAll('_', ' ') || 'Unspecified'}</span>
                {x.count}
              </div>
            ))}
            {!data.featureUsage.length && <p>No conversations yet.</p>}
          </div>
          {data.usageOverTime?.length > 0 && (
            <div className="tableWrap">
              <table>
                <thead>
                  <tr>
                    <th>Month</th>
                    <th className="num">New conversations</th>
                  </tr>
                </thead>
                <tbody>
                  {data.usageOverTime.map((r) => (
                    <tr key={r.month}>
                      <td>{r.month}</td>
                      <td className="num">{r.conversations}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </>
  )
}
export default function Settings({ usageOnly }) {
  const { user, setUser, logout } = useAuth(),
    { theme, setTheme } = useTheme(),
    { models, search } = useWorkspace()
  const [busy, wait] = useState(false)
  async function submit(e) {
    e.preventDefault()
    const form = e.currentTarget,
      data = Object.fromEntries(new FormData(form))
    if (data.newPassword) {
      const message = validatePasswords(data)
      if (message) return toast.error(message)
    }
    wait(true)
    try {
      if (data.name) setUser(await auth.update(data))
      else {
        await auth.password(data)
        form.reset()
      }
      toast.success('Changes saved')
    } catch (err) {
      toast.error(errorText(err))
    } finally {
      wait(false)
    }
  }
  if (usageOnly)
    return (
      <div className="page">
        <Usage />
      </div>
    )
  return (
    <div className="page" style={{ maxWidth: 880 }}>
      <PageHeader title="Settings" description="Manage your account and workspace preferences." />
      <form className="panel stack" onSubmit={submit}>
        <div className="row">
          <span className="avatar">{user.name[0].toUpperCase()}</span>
          <h3>Profile</h3>
        </div>
        <label>
          Display name
          <input name="name" defaultValue={user.name} minLength={2} maxLength={50} required />
        </label>
        <label>
          Email address
          <input
            type="email"
            name="email"
            readOnly={user.authProvider === 'google'}
            defaultValue={user.email}
            required
          />
        </label>
        <div>
          <button className="btn primary" disabled={busy}>
            Save profile
          </button>
        </div>
      </form>
      <section className="panel stack">
        <h3>Appearance</h3>
        <div className="row wrap">
          {['Light', 'Dark', 'System'].map((t) => (
            <button
              key={t}
              className={'btn ' + (theme === t.toLowerCase() ? 'primary' : '')}
              aria-pressed={theme === t.toLowerCase()}
              onClick={() => setTheme(t.toLowerCase())}
            >
              {t}
            </button>
          ))}
        </div>
        <h3>AI preferences</h3>
        <div className="row wrap">
          <p className="grow">
            {models.length
              ? 'Default chat model on this device'
              : 'Chat uses the server’s default model.'}
          </p>
          <ModelSelector />
        </div>
      </section>
      {user.authProvider !== 'google' && (
        <form className="panel stack" onSubmit={submit}>
          <h3>Change password</h3>
          <Password label="Current password" current name="currentPassword" />
          <Password label="New password" name="newPassword" />
          <Password label="Confirm password" name="confirmPassword" />
          <div>
            <button className="btn" disabled={busy}>
              Update password
            </button>
          </div>
        </form>
      )}
      <section className="panel stack">
        <h3>Data and privacy</h3>
        <p>
          Archiving keeps your conversation. Deleting a chat also removes its original uploads.
          Deleting a file separately leaves previous messages and quotes in your chat history.
        </p>
        <div className="row wrap">
          <Link to="/documents">Manage files</Link>
          <button className="control" onClick={search}>
            Find conversations
          </button>
          <Link to="/dashboard">Usage</Link>
          <button className="btn" onClick={logout}>
            Sign out
          </button>
        </div>
      </section>
    </div>
  )
}
