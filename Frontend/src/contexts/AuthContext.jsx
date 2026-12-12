import { createContext, useContext, useEffect, useState } from 'react'
import { auth, errorText } from '../utils/api'
import { Problem, Loading } from '../components/ui/Controls'
import toast from 'react-hot-toast'
const Auth = createContext()
export const useAuth = () => useContext(Auth)
export function AuthProvider({ children }) {
  const [user, setUser] = useState(),
    [error, setError] = useState()
  function check() {
    setError(null)
    auth
      .profile()
      .then(setUser)
      .catch((e) => ([401, 403].includes(e.response?.status) ? setUser(null) : setError(e)))
  }
  useEffect(() => {
    check()
    const expired = () => setUser(null)
    window.addEventListener('session-expired', expired)
    return () => window.removeEventListener('session-expired', expired)
  }, [])
  async function logout() {
    try {
      await auth.logout()
      setUser(null)
    } catch (e) {
      if (e.response?.status === 401) setUser(null)
      else toast.error(errorText(e))
    }
  }
  return (
    <Auth.Provider value={{ user, setUser, logout }}>
      {user === undefined &&
      !/^\/(login|register|forgot-password|reset-password)/.test(location.pathname) ? (
        error ? (
          <Problem error={error} retry={check} />
        ) : (
          <Loading />
        )
      ) : (
        children
      )}
    </Auth.Provider>
  )
}
