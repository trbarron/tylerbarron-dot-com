import type { ReactNode } from 'react';
import { TextField } from '~/components/Field';
import { USERNAME_MAX } from '~/utils/username';

interface UsernameFieldProps {
  value: string;
  onChange: (username: string) => void;
  hint?: ReactNode;
  /** Shown in place of the hint. */
  error?: ReactNode;
  autoFocus?: boolean;
}

/** The username input every game uses. */
export default function UsernameField({ value, onChange, hint, error, autoFocus }: UsernameFieldProps) {
  return (
    <TextField
      label="Username"
      value={value}
      onChange={(e) => onChange(e.target.value)}
      maxLength={USERNAME_MAX}
      autoComplete="nickname"
      autoCapitalize="none"
      spellCheck={false}
      autoFocus={autoFocus}
      aria-invalid={!!error}
      hint={error ? <strong role="alert">{error}</strong> : hint}
    />
  );
}
