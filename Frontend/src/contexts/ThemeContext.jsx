import { createContext, useContext, useLayoutEffect, useMemo, useState } from 'react'
import { ThemeProvider as MuiProvider, useMediaQuery } from '@mui/material'
import { tokens, appTheme } from '../theme/muiTheme'
const Theme = createContext()
export const useTheme = () => useContext(Theme)
export function ThemeProvider({ children }) {
  const [theme, setTheme] = useState(() => localStorage.getItem('theme') || 'system')
  const system = useMediaQuery('(prefers-color-scheme: dark)', { noSsr: true })
  const dark = theme === 'dark' || (theme === 'system' && system)
  const mui = useMemo(() => appTheme(dark), [dark])
  useLayoutEffect(() => {
    const root = document.documentElement
    root.classList.toggle('dark', dark)
    root.style.colorScheme = dark ? 'dark' : 'light'
    for (const [key, value] of Object.entries(tokens(dark)))
      root.style.setProperty('--' + key, value)
    localStorage.setItem('theme', theme)
  }, [dark, theme])
  return (
    <Theme.Provider value={{ theme, setTheme, dark }}>
      <MuiProvider theme={mui}>{children}</MuiProvider>
    </Theme.Provider>
  )
}
