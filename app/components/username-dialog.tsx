import { useState, type FormEvent } from 'react';
import Button from '~/components/button';
import Dialog from '~/components/dialog';
import UsernameField from '~/components/username-field';
import { USERNAME_RE, USERNAME_RULE } from '~/utils/username';

interface UsernameDialogProps {
  onSubmit: (username: string) => void;
  onCancel: () => void;
  cancelLabel?: string;
}

/** Asks for a username. Render it only while it's wanted. */
export default function UsernameDialog({ onSubmit, onCancel, cancelLabel = 'Cancel' }: UsernameDialogProps) {
  const [username, setUsername] = useState('');
  const [invalid, setInvalid] = useState(false);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const name = username.trim();
    if (USERNAME_RE.test(name)) onSubmit(name);
    else setInvalid(true);
  };

  return (
    // The input is the first focusable element, so opening the dialog focuses it.
    <Dialog open onClose={onCancel} title="Enter Your Username">
      <form onSubmit={handleSubmit} className="space-y-6 p-6">
        <UsernameField
          value={username}
          onChange={(name) => {
            setUsername(name);
            setInvalid(false);
          }}
          hint="Shown on the daily leaderboard."
          error={invalid && USERNAME_RULE}
        />
        <div className="grid grid-cols-2 gap-4">
          <Button onClick={onCancel}>{cancelLabel}</Button>
          <Button type="submit" variant="primary" disabled={!username.trim()}>
            Submit
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
