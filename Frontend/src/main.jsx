import { lazy, Suspense } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import { Toaster } from 'react-hot-toast'
import { AuthProvider, useAuth } from './contexts/AuthContext'
import { ThemeProvider } from './contexts/ThemeContext'
import { Boundary, Loading } from './components/ui/Controls'
import { canAccessAdmin, canAccessAnalytics } from './constants/permissions'
import './index.css'
const Shell = lazy(() => import('./components/layout/AppShell'))
const Chat = lazy(() => import('./features/chat/Chat'))
const Library = lazy(() => import('./features/documents/Library'))
const Finance = lazy(() => import('./features/analytics/Finance'))
const Settings = lazy(() => import('./features/settings/Settings'))
const Admin = lazy(() => import('./features/admin/Admin'))
const Auth = lazy(() => import('./features/auth/Auth'))
function App() {
  const { user } = useAuth()
  return (
    <Suspense fallback={<Loading />}>
      <Routes>
        {['login', 'register', 'forgot-password', 'reset-password'].map((mode) => (
          <Route
            key={mode}
            path={'/' + mode}
            element={
              user && mode !== 'reset-password' ? (
                <Navigate replace to="/" />
              ) : (
                <Auth key={mode} mode={mode} />
              )
            }
          />
        ))}
        <Route element={user ? <Shell key={user._id} /> : <Navigate to="/login" replace />}>
          <Route index element={<Chat />} />
          <Route path="documents" element={<Library />} />
          {canAccessAnalytics(user?.role) &&
            ['analytics', 'compare', 'reports'].map((mode) => (
              <Route key={mode} path={mode} element={<Finance key={mode} mode={mode} />} />
            ))}
          <Route path="settings" element={<Settings />} />
          <Route path="dashboard" element={<Settings usageOnly />} />
          {canAccessAnalytics(user?.role) && (
            <Route path="executive" element={<Navigate replace to="/analytics" />} />
          )}
          {canAccessAdmin(user?.role) && <Route path="admin" element={<Admin />} />}
        </Route>
        <Route path="*" element={<Navigate replace to="/" />} />
      </Routes>
    </Suspense>
  )
}
createRoot(document.getElementById('root')).render(
  <BrowserRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
    <ThemeProvider>
      <Boundary>
        <AuthProvider>
          <App />
        </AuthProvider>
      </Boundary>
      <Toaster
        position="top-center"
        toastOptions={{
          style: {
            background: 'var(--card)',
            color: 'var(--ink)',
            border: '1px solid var(--line)',
            fontSize: 14,
          },
        }}
      />
    </ThemeProvider>
  </BrowserRouter>,
)
