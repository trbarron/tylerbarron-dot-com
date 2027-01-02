interface DailyCompletionMessageProps {
  totalScore: number;
}

export default function DailyCompletionMessage({ totalScore }: DailyCompletionMessageProps) {
  return (
    <div className="bg-accent mb-4 border-4 border-black p-6">
      <div className="text-center">
        <h2 className="font-neo mb-4 text-2xl font-bold text-white uppercase">Daily complete</h2>

        <div className="border-2 border-black bg-white p-4">
          <div className="font-neo text-4xl font-bold text-black">{totalScore}</div>
          <div className="font-neo text-sm text-gray-600 uppercase">Total Points</div>
        </div>
      </div>
    </div>
  );
}
