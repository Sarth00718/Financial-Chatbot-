import { createTheme } from '@mui/material/styles'
export const tokens = (dark) => ({
  bg: dark ? '#212121' : '#ffffff',
  side: dark ? '#171717' : '#f7f8fa',
  soft: dark ? '#2a2a2a' : '#f3f4f6',
  card: dark ? '#303030' : '#ffffff',
  ink: dark ? '#ececec' : '#111827',
  secondary: dark ? '#a3a3a3' : '#6b7280',
  muted: dark ? '#737373' : '#9ca3af',
  line: dark ? '#383838' : '#e5e7eb',
  sub: dark ? '#b9b9b9' : '#586273',
  accent: '#10a37f',
  hover: '#0d8a6a',
  brand: dark ? '#54d9b6' : '#08745a',
  solid: dark ? '#08795f' : '#08795f',
  tint: dark ? '#183e36' : '#e3f5ef',
  success: '#16a34a',
  warning: '#d97706',
  error: '#dc2626',
  info: '#2563eb',
  danger: dark ? '#ff9898' : '#be2727',
})
export function appTheme(dark) {
  const t = tokens(dark)
  return createTheme({
    palette: {
      mode: dark ? 'dark' : 'light',
      primary: { main: t.brand },
      background: { default: t.bg, paper: t.card },
      text: { primary: t.ink, secondary: t.sub },
      divider: t.line,
    },
    shape: { borderRadius: 10 },
    typography: {
      fontFamily: 'Inter, "Segoe UI", sans-serif',
      button: { textTransform: 'none', fontWeight: 600 },
    },
    components: {
      MuiPaper: { styleOverrides: { root: { backgroundImage: 'none' } } },
      MuiMenu: {
        styleOverrides: {
          paper: {
            border: '1px solid ' + t.line,
            boxShadow: '0 8px 28px #1018281a',
            maxWidth: 'min(92vw,360px)',
          },
        },
      },
      MuiMenuItem: {
        styleOverrides: {
          root: {
            gap: 12,
            fontSize: 14,
            minHeight: 40,
            whiteSpace: 'normal',
            overflowWrap: 'anywhere',
          },
        },
      },
      MuiDialog: {
        styleOverrides: {
          paper: { margin: 16, width: 'calc(100% - 32px)', maxHeight: 'calc(100dvh - 32px)' },
        },
      },
      MuiTooltip: { defaultProps: { enterDelay: 400, arrow: true } },
      MuiSkeleton: { defaultProps: { animation: 'pulse', variant: 'rounded' } },
    },
  })
}
