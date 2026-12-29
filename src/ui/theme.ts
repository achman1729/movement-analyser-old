/**
 * Purpose: The look of the app. Material UI's components take their colours and fonts from here, so
 * the project needs no CSS file.
 * How it works: Material UI starts from its own design, and this changes only what's listed. The app
 * is light or dark, whichever the phone or laptop is set to.
 */
import { createTheme } from '@mui/material/styles'

export const theme = createTheme({
  colorSchemes: { dark: true },
  typography: {
    // The device's own font, so there is nothing to download.
    fontFamily: 'system-ui, sans-serif',
    // Material UI writes button labels in capitals unless told otherwise.
    button: { textTransform: 'none' },
  },
})
