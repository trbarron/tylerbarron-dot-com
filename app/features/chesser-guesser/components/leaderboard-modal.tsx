import Leaderboard from './leaderboard';
import Button from '~/components/button';
import Dialog from '~/components/dialog';

interface LeaderboardModalProps {
  isOpen: boolean;
  onClose: () => void;
  username: string;
  date: string;
}

export default function LeaderboardModal({ isOpen, onClose, username, date }: LeaderboardModalProps) {
  if (!isOpen) return null;

  return (
    <Dialog open onClose={onClose} title="Daily Results">
      <div className="p-6">
        <Leaderboard username={username} date={date} />

        <div className="mt-6 flex justify-center">
          <Button variant="primary" onClick={onClose}>
            Close
          </Button>
        </div>
      </div>
    </Dialog>
  );
}
