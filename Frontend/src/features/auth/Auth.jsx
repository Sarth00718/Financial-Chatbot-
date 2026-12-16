import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  ArrowRight,
  ChartNoAxesCombined,
  Eye,
  EyeOff,
  FileSearch,
  GitCompareArrows,
  ShieldCheck,
} from 'lucide-react'
import { Brand, Icon, Problem } from '../../components/ui/Controls'
import { ThemeToggle } from '../../components/layout/AppShell'
import { useAuth } from '../../contexts/AuthContext'
import { auth, GOOGLE_AUTH_URL, errorText } from '../../utils/api'
import './auth.css'
export function Password({ label = 'Password', name = 'password', current }) {
  const [show, set] = useState(false)
  return (
    <label>
      {label}
      <span className="password">
        <input
          type={show ? 'text' : 'password'}
          name={name}
          autoComplete={current ? 'current-password' : 'new-password'}
          required
          minLength={current ? 1 : 6}
          maxLength={100}
        />
        <Icon
          label={(show ? 'Hide ' : 'Show ') + label.toLowerCase()}
          icon={show ? EyeOff : Eye}
          onClick={() => set(!show)}
        />
      </span>
    </label>
  )
}
export function validatePasswords(data) {
  const password = data.newPassword || data.password
  if (new TextEncoder().encode(password).length > 72) return 'Use a password of at most 72 bytes.'
  if (!/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)/.test(password))
    return 'Include uppercase and lowercase letters and a number.'
  if (password !== data.confirmPassword) return 'Passwords do not match.'
}
const labels = {
  login: ['Welcome back', 'Sign in to your financial workspace.', 'Sign in'],
  register: ['Create your account', 'Get started with FinChat AI.', 'Create account'],
  'forgot-password': [
    'Forgot password?',
    'Enter the email you use to sign in.',
    'Email reset link',
  ],
  'reset-password': [
    'Choose a new password',
    'Create a new password for your account.',
    'Reset password',
  ],
}
export default function Auth({ mode }) {
  const { setUser } = useAuth(),
    go = useNavigate()
  const [options, set] = useState({}),
    [busy, wait] = useState(false),
    [error, fail] = useState(),
    [sent, done] = useState(false)
  const login = mode === 'login',
    register = mode === 'register',
    forgot = mode === 'forgot-password',
    reset = mode === 'reset-password'
  useEffect(() => {
    auth
      .options()
      .then(set)
      .catch(() => set({}))
  }, [])
  const [title, description, submit] = labels[mode]
  async function send(e) {
    e.preventDefault()
    const data = Object.fromEntries(new FormData(e.currentTarget))
    if (register || reset) {
      const message = validatePasswords(data)
      if (message) return fail(message)
    }
    wait(true)
    fail(null)
    try {
      if (forgot) {
        await auth.forgot(data)
        done(true)
      } else if (reset) {
        await auth.reset({
          ...data,
          token: new URLSearchParams(location.hash.slice(1)).get('token'),
        })
        setUser(null)
        go('/login', { replace: true })
      } else {
        setUser(await auth[mode](data))
        go('/', { replace: true })
      }
    } catch (err) {
      fail(
        reset && err.response?.status === 400
          ? 'This link is invalid or expired. Request another one.'
          : register && err.response?.status === 409
            ? 'Email already registered. Sign in to continue.'
            : errorText(err),
      )
    } finally {
      wait(false)
    }
  }
  return (
    <main className="auth">
      <div className="authTheme">
        <ThemeToggle />
      </div>
      <div className="authGrid">
        <div className="authBox panel">
          <Brand />
          <h1>{title}</h1>
          <p>{description}</p>
          {sent ? (
            <p role="status">
              If a matching account exists, check your inbox for a link that expires in 30 minutes.
            </p>
          ) : (
            <>
              {options.google && (login || register) && (
                <>
                  <a className="btn google" href={GOOGLE_AUTH_URL}>
                    Continue with Google
                    <ArrowRight />
                  </a>
                  <div className="or">or use email</div>
                </>
              )}
              <form className="stack" onSubmit={send}>
                {register && (
                  <label>
                    Full name
                    <input name="name" autoComplete="name" required minLength={2} maxLength={50} />
                  </label>
                )}
                {!reset && (
                  <label>
                    Email address
                    <input
                      type="email"
                      name="email"
                      autoComplete="email"
                      placeholder="you@company.com"
                      required
                    />
                  </label>
                )}
                {!forgot && (
                  <Password
                    current={login}
                    name={reset ? 'newPassword' : 'password'}
                    label={reset ? 'New password' : 'Password'}
                  />
                )}
                {(register || reset) && (
                  <>
                    <small>
                      Use 6 or more characters (maximum 72 bytes) with an uppercase letter, a
                      lowercase letter and a number.
                    </small>
                    <Password label="Confirm password" name="confirmPassword" />
                  </>
                )}
                {login && options.recovery && <Link to="/forgot-password">Forgot password?</Link>}
                {error && <Problem error={error} />}
                <button className="btn primary" disabled={busy}>
                  {busy ? 'Please wait…' : submit}
                  <ArrowRight />
                </button>
              </form>
            </>
          )}
          <p className="authFoot">
            {login ? 'New to FinChat AI? ' : register ? 'Already have an account? ' : ''}
            <Link to={login ? '/register' : '/login'}>
              {login ? 'Create an account' : 'Back to sign in'}
            </Link>
          </p>
        </div>
        <aside className="authShowcase" aria-hidden="true">
          <div className="showcaseCard">
            <div className="showcaseGlow" />
            <div className="row showcaseHead">
              <span className="statusDot emerald" />
              <span className="small">Financial Document Intelligence</span>
            </div>
            <h2>Turn complex filings into verified answers.</h2>
            <p>
              Upload PDFs, spreadsheets, and scanned statements. Ask questions and inspect every
              source citation in seconds.
            </p>
            <div className="showcaseList stack">
              <div className="row showcaseItem">
                <span className="accentBadge emerald">
                  <FileSearch size={17} />
                </span>
                <div>
                  <strong>Source-grounded RAG</strong>
                  <small>Page-level citations and inline document preview</small>
                </div>
              </div>
              <div className="row showcaseItem">
                <span className="accentBadge blue">
                  <ChartNoAxesCombined size={17} />
                </span>
                <div>
                  <strong>Structured analytics</strong>
                  <small>KPI extraction, financial ratios, and interactive charts</small>
                </div>
              </div>
              <div className="row showcaseItem">
                <span className="accentBadge purple">
                  <GitCompareArrows size={17} />
                </span>
                <div>
                  <strong>Multi-document comparison</strong>
                  <small>Compare reporting periods and spot variances fast</small>
                </div>
              </div>
              <div className="row showcaseItem">
                <span className="accentBadge orange">
                  <ShieldCheck size={17} />
                </span>
                <div>
                  <strong>Workspace security</strong>
                  <small>Role-based access and encrypted document storage</small>
                </div>
              </div>
            </div>
          </div>
        </aside>
      </div>
    </main>
  )
}
