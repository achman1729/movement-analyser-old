/**
 * Purpose: A labelled drop-down list. The page uses one for each setting.
 * How it works: It wraps Material UI's TextField. With `native`, tapping it opens the phone's own
 * list, which is easier to use than one drawn by the page.
 */
import { TextField } from '@mui/material'

interface ChoiceFieldProps<Value extends string | number> {
  label: string
  value: Value
  /** Each choice: the value the app uses, then the text people see. */
  choices: readonly (readonly [value: Value, text: string])[]
  disabled: boolean
  onChange: (value: Value) => void
}

export function ChoiceField<Value extends string | number>({
  label,
  value,
  choices,
  disabled,
  onChange,
}: Readonly<ChoiceFieldProps<Value>>) {
  /** The browser hands back plain text, so look up which choice it belongs to. */
  function handleChange(text: string) {
    const chosen = choices.find(([choice]) => String(choice) === text)
    if (chosen) onChange(chosen[0])
  }

  return (
    <TextField
      select
      fullWidth
      label={label}
      value={value}
      disabled={disabled}
      onChange={(event) => handleChange(event.target.value)}
      slotProps={{ select: { native: true } }}
    >
      {choices.map(([choice, text]) => (
        <option key={choice} value={choice}>
          {text}
        </option>
      ))}
    </TextField>
  )
}
