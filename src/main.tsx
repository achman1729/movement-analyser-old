/**
 * Purpose: Starts the app. This is the first code that index.html loads.
 * How it works: It puts <App /> into the empty "root" element, inside Material UI's theme.
 * CssBaseline removes the small style differences between browsers.
 */
import CssBaseline from '@mui/material/CssBaseline'
import { ThemeProvider } from '@mui/material/styles'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App.tsx'
import { theme } from './ui/theme'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ThemeProvider theme={theme}>
      <CssBaseline enableColorScheme />
      <App />
    </ThemeProvider>
  </StrictMode>,
)
