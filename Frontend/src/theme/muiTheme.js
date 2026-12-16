import { createTheme } from '@mui/material/styles'

export const tokens = (dark) => ({
  // Black & white foundation
  bg: dark ? '#09090b' : '#ffffff',
  side: dark ? '#111114' : '#fafafa',
  soft: dark ? '#1c1c21' : '#f4f4f5',
  card: dark ? '#141418' : '#ffffff',
  elevated: dark ? '#18181d' : '#ffffff',
  ink: dark ? '#fafafa' : '#09090b',
  sub: dark ? '#a1a1aa' : '#52525b',
  secondary: dark ? '#71717a' : '#71717a',
  muted: dark ? '#52525b' : '#a1a1aa',
  line: dark ? '#27272a' : '#e4e4e7',
  glass: dark ? 'rgba(17, 17, 20, 0.78)' : 'rgba(255, 255, 255, 0.82)',

  // Primary brand (Emerald)
  accent: '#10b981',
  hover: '#059669',
  brand: dark ? '#34d399' : '#059669',
  solid: '#059669',
  tint: dark ? 'rgba(16, 185, 129, 0.15)' : 'rgba(16, 185, 129, 0.1)',

  // Purpose-driven SaaS color accents
  emerald: '#10b981',
  'emerald-ink': dark ? '#34d399' : '#059669',
  'emerald-tint': dark ? 'rgba(16, 185, 129, 0.15)' : 'rgba(16, 185, 129, 0.1)',

  blue: '#3b82f6',
  'blue-ink': dark ? '#60a5fa' : '#2563eb',
  'blue-tint': dark ? 'rgba(59, 130, 246, 0.15)' : 'rgba(59, 130, 246, 0.1)',

  purple: '#8b5cf6',
  'purple-ink': dark ? '#a78bfa' : '#7c3aed',
  'purple-tint': dark ? 'rgba(139, 92, 246, 0.15)' : 'rgba(139, 92, 246, 0.1)',

  orange: '#f97316',
  'orange-ink': dark ? '#fb923c' : '#ea580c',
  'orange-tint': dark ? 'rgba(249, 115, 22, 0.15)' : 'rgba(249, 115, 22, 0.1)',

  red: '#ef4444',
  'red-ink': dark ? '#f87171' : '#dc2626',
  'red-tint': dark ? 'rgba(239, 68, 68, 0.15)' : 'rgba(239, 68, 68, 0.1)',

  // Semantic aliases
  success: '#10b981',
  warning: '#f97316',
  error: '#ef4444',
  info: '#3b82f6',
  danger: dark ? '#f87171' : '#dc2626',

  // Elevation shadows
  'shadow-sm': dark
    ? '0 1px 2px rgba(0, 0, 0, 0.45), 0 0 0 1px rgba(255, 255, 255, 0.03)'
    : '0 1px 2px rgba(9, 9, 11, 0.04), 0 1px 3px rgba(9, 9, 11, 0.03)',
  'shadow-md': dark
    ? '0 8px 24px -4px rgba(0, 0, 0, 0.6), 0 0 0 1px rgba(255, 255, 255, 0.05)'
    : '0 8px 24px -4px rgba(9, 9, 11, 0.07), 0 2px 6px -1px rgba(9, 9, 11, 0.04)',
  'shadow-lg': dark
    ? '0 20px 44px -12px rgba(0, 0, 0, 0.75), 0 0 0 1px rgba(255, 255, 255, 0.06)'
    : '0 20px 44px -12px rgba(9, 9, 11, 0.12), 0 4px 12px -2px rgba(9, 9, 11, 0.05)',
})

export const chartPalette = ['#10b981', '#3b82f6', '#8b5cf6', '#f97316', '#ef4444']

export function appTheme(dark) {
  const t = tokens(dark)
  return createTheme({
    palette: {
      mode: dark ? 'dark' : 'light',
      primary: { main: t.brand },
      secondary: { main: t.purple },
      success: { main: t.emerald },
      info: { main: t.blue },
      warning: { main: t.orange },
      error: { main: t.red },
      background: { default: t.bg, paper: t.card },
      text: { primary: t.ink, secondary: t.sub },
      divider: t.line,
    },
    shape: { borderRadius: 12 },
    typography: {
      fontFamily: 'Inter, "Segoe UI", system-ui, -apple-system, sans-serif',
      button: { textTransform: 'none', fontWeight: 600 },
    },
    components: {
      MuiPaper: {
        styleOverrides: {
          root: {
            backgroundImage: 'none',
          },
        },
      },
      MuiMenu: {
        styleOverrides: {
          paper: {
            backgroundColor: t.elevated,
            border: '1px solid ' + t.line,
            borderRadius: 12,
            boxShadow: t['shadow-lg'],
            maxWidth: 'min(92vw, 360px)',
            padding: 4,
          },
        },
      },
      MuiMenuItem: {
        styleOverrides: {
          root: {
            gap: 10,
            fontSize: 13.5,
            fontWeight: 500,
            minHeight: 38,
            borderRadius: 8,
            margin: '1px 0',
            whiteSpace: 'normal',
            overflowWrap: 'anywhere',
            transition: 'background-color 0.14s ease, color 0.14s ease',
            '&.Mui-selected': {
              backgroundColor: t.tint,
              color: t.brand,
              fontWeight: 600,
              '&:hover': {
                backgroundColor: t.tint,
              },
            },
          },
        },
      },
      MuiDialog: {
        styleOverrides: {
          paper: {
            backgroundColor: t.elevated,
            border: '1px solid ' + t.line,
            borderRadius: 16,
            boxShadow: t['shadow-lg'],
            margin: 16,
            width: 'calc(100% - 32px)',
            maxHeight: 'calc(100dvh - 32px)',
          },
        },
      },
      MuiDialogTitle: {
        styleOverrides: {
          root: {
            padding: '18px 20px 12px',
            borderBottom: '1px solid ' + t.line,
          },
        },
      },
      MuiDialogContent: {
        styleOverrides: {
          root: {
            padding: '18px 20px 20px !important',
          },
        },
      },
      MuiTooltip: {
        defaultProps: { enterDelay: 350, arrow: true },
        styleOverrides: {
          tooltip: {
            backgroundColor: dark ? '#27272a' : '#18181b',
            color: '#fafafa',
            fontSize: 12,
            fontWeight: 500,
            borderRadius: 8,
            padding: '6px 10px',
          },
          arrow: {
            color: dark ? '#27272a' : '#18181b',
          },
        },
      },
      MuiSkeleton: { defaultProps: { animation: 'wave', variant: 'rounded' } },
    },
  })
}
