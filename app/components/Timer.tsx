import { memo, useEffect, useState } from 'react';

interface TimerProps {
  timeRemaining: number;
}

/**
 * Seconds left, counting down from `seconds` in tenths. The clock runs in a
 * worker, which background tabs throttle less than the page's own timers.
 */
function useCountdown(seconds: number): number {
  const [displayTime, setDisplayTime] = useState(seconds);

  useEffect(() => {
    // Create a worker blob
    const workerCode = `
      let timer;
      self.onmessage = (e) => {
        if (e.data.type === 'start') {
          clearInterval(timer);
          let time = Math.max(0, e.data.time);
          self.postMessage(time);
          timer = setInterval(() => {
            time = Math.max(0, time - 0.1);
            self.postMessage(time);
            if (time === 0) {
              clearInterval(timer);
            }
          }, 100);
        }
      };
    `;

    const url = URL.createObjectURL(new Blob([workerCode], { type: 'application/javascript' }));
    const worker = new Worker(url);
    worker.onmessage = (e) => setDisplayTime(e.data);
    worker.postMessage({ type: 'start', time: seconds });

    return () => {
      worker.terminate();
      URL.revokeObjectURL(url);
    };
  }, [seconds]);
  return displayTime;
}

const Timer = memo(function Timer({ timeRemaining: initialTime }: TimerProps) {
  const displayTime = useCountdown(initialTime);

  // Calculate progress percentage
  const progress = (displayTime / initialTime) * 100;

  return (
    <div className="w-full">
      <div className="relative h-4 overflow-hidden rounded-full border border-black bg-gray-200">
        {/* eslint-disable react/forbid-dom-props */}
        <div className="bg-accent absolute h-full transition-all" style={{ width: `${progress}%` }} />
        {/* eslint-enable react/forbid-dom-props */}
      </div>
      <div className="font-neo mt-1 text-center text-sm font-bold text-black">{displayTime.toFixed(1)}s</div>
    </div>
  );
});

export default Timer;
