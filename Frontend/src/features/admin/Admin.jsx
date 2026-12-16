import { useEffect, useState } from 'react'
import { Ellipsis, ShieldCheck, Trash2, UserRoundCog } from 'lucide-react'
import { admin } from '../../utils/api'
import { useAuth } from '../../contexts/AuthContext'
import { useWorkspace } from '../../components/layout/AppShell'
import {
  Dropdown,
  Empty,
  Loading,
  PageHeader,
  Pager,
  Problem,
  SearchInput,
  useDebounce,
} from '../../components/ui/Controls'
import '../analytics/finance.css'
export default function Admin() {
  const { user } = useAuth(),
    { confirm } = useWorkspace()
  const [term, set] = useState(''),
    q = useDebounce(term),
    [role, filter] = useState(''),
    [status, active] = useState(''),
    [page, show] = useState(0)
  const [users, list] = useState(),
    [stats, update] = useState(),
    [health, check] = useState(),
    [error, fail] = useState(),
    [reload, setReload] = useState(0)
  const refresh = () => setReload((n) => n + 1)
  useEffect(() => {
    admin
      .stats()
      .then(update)
      .catch(() => update(null))
    admin
      .health()
      .then(check)
      .catch(() => check(null))
  }, [reload])
  useEffect(() => {
    const a = new AbortController()
    list(null)
    fail(null)
    admin
      .users(
        {
          page: page + 1,
          limit: 12,
          search: q || undefined,
          role: role || undefined,
          isActive: status || undefined,
        },
        a.signal,
      )
      .then(list)
      .catch((e) => {
        if (!a.signal.aborted) fail(e)
      })
    return () => a.abort()
  }, [q, page, status, role, reload])
  function actions(u) {
    const ask =
      (title, run, danger = false) =>
      () =>
        confirm({
          title: title + '?',
          text:
            u.email +
            (title === 'Delete account'
              ? ' and all associated data will be permanently removed.'
              : ''),
          danger,
          submit: title,
          run: async () => {
            await run()
            show(0)
            refresh()
          },
        })
    return [
      ...['user', 'analyst', 'admin']
        .filter((r) => u.role !== r)
        .map((r) => ['Make ' + r, ask('Make ' + r, () => admin.role(u._id, r)), UserRoundCog]),
      [
        u.isActive ? 'Deactivate' : 'Activate',
        ask(u.isActive ? 'Deactivate' : 'Activate', () => admin.status(u._id, !u.isActive)),
        ShieldCheck,
      ],
      ['Delete account', ask('Delete account', () => admin.remove(u._id), true), Trash2],
    ]
  }
  const overview = stats?.overview
  return (
    <div className="page">
      <PageHeader title="Administration" description="Workspace activity and account access.">
        <button className="btn purple" onClick={refresh}>
          Refresh
        </button>
      </PageHeader>
      {stats === null ? (
        <Problem error="Statistics unavailable." retry={refresh} />
      ) : !overview ? (
        <Loading />
      ) : (
        <div className="metrics">
          {[
            ['Total users', overview.totalUsers, 'blue'],
            ['Active in 7 days', overview.activeUsersLastWeek, 'emerald'],
            ['Documents', overview.totalDocuments, 'purple'],
            ['Messages', overview.totalMessages, 'blue'],
            [
              'Processing',
              stats.documentStats?.find((s) => s._id === 'processing')?.count ?? 0,
              'orange',
            ],
          ].map(([label, n, tone]) => (
            <div key={label} className={'panel interactive metric ' + tone}>
              <p>{label}</p>
              <strong>{n ?? 'Not available'}</strong>
            </div>
          ))}
        </div>
      )}
      <div className="row wrap healthBar">
        <span
          className={'statusDot ' + (health?.database === 'connected' ? 'emerald' : 'orange')}
          aria-hidden="true"
        />
        <span>
          Database · <strong>{health?.database || 'Not available'}</strong>
        </span>
        {health && (
          <span>
            · Uptime {Math.floor(health.uptime / 60)} min · Heap {health.memory.heapUsed}
          </span>
        )}
      </div>
      <h2>User access</h2>
      <div className="row wrap">
        <SearchInput
          placeholder="Search by name or email"
          value={term}
          set={(v) => {
            set(v)
            show(0)
          }}
        />
        <select
          value={role}
          aria-label="Role"
          onChange={(e) => {
            filter(e.target.value)
            show(0)
          }}
        >
          <option value="">All roles</option>
          <option>user</option>
          <option>analyst</option>
          <option>admin</option>
        </select>
        <select
          value={status}
          aria-label="Status"
          onChange={(e) => {
            active(e.target.value)
            show(0)
          }}
        >
          <option value="">All statuses</option>
          <option value="true">Active</option>
          <option value="false">Inactive</option>
        </select>
      </div>
      {error ? (
        <Problem error={error} retry={refresh} />
      ) : !users ? (
        <Loading />
      ) : !users.users.length ? (
        <Empty title="No matching users">
          <p>Try a different filter.</p>
        </Empty>
      ) : (
        <>
          <div className="tableWrap">
            <table>
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Email</th>
                  <th>Role</th>
                  <th>Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {users.users.map((u) => (
                  <tr key={u._id}>
                    <td>{u.name}</td>
                    <td>{u.email}</td>
                    <td>
                      <span
                        className={
                          'tag ' +
                          (u.role === 'admin' ? 'purple' : u.role === 'analyst' ? 'blue' : '')
                        }
                      >
                        {u.role}
                      </span>
                    </td>
                    <td>
                      <span className={'tag ' + (u.isActive ? 'processed' : 'red')}>
                        <span
                          className={'statusDot ' + (u.isActive ? 'emerald' : 'red')}
                          aria-hidden="true"
                        />
                        {u.isActive ? 'Active' : 'Inactive'}
                      </span>
                    </td>
                    <td>
                      {u._id !== user._id ? (
                        <Dropdown label={'Manage ' + u.name} icon={Ellipsis} items={actions(u)} />
                      ) : (
                        'You'
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pager page={page} pages={users.pagination.pages} set={show} />
        </>
      )}
    </div>
  )
}
