/**
 * Purpose: The whole page. For now it only shows the app's name.
 * How it works: Material UI's components do the styling, with the theme in ui/theme.ts.
 */
import { Container, Typography } from '@mui/material'

export default function App() {
  return (
    <Container component="main" maxWidth="md" sx={{ py: 2 }}>
      <Typography variant="h5" component="h1">
        Movement analyser
      </Typography>
    </Container>
  )
}
