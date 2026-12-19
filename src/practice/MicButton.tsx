import { useEffect, useRef, useState } from 'react';
import { Mic, Square } from 'lucide-react';

export function HandsFreeChoices({ enable }: { enable: (mode: 'pause' | 'command') => void }) {
  return (
    <div className="flex flex-wrap gap-x-4">
      <button className="quiet" onClick={() => enable('pause')}>
        <Mic size={15} /> Enable hands-free · 6-second pause
      </button>
      <button className="quiet" onClick={() => enable('command')}>
        <Mic size={15} /> Enable hands-free · voice command
      </button>
    </div>
  );
}

interface Props {
  listening: boolean;
  disabled: boolean;
  finishing: boolean;
  countdown?: number;
  onClick: () => void;
}

// Keep the same focusable button on screen when a long prompt, a reply
// or a small viewport pushes the answer box out of view.
export default function MicButton({ listening, disabled, finishing, countdown, onClick }: Props) {
  const anchor = useRef<HTMLSpanElement>(null);
  const [floating, setFloating] = useState(false);
  useEffect(() => {
    if (!listening || !anchor.current || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(([entry]) => setFloating(entry.intersectionRatio < 0.98), {
      threshold: [0, 0.98],
    });
    observer.observe(anchor.current);
    return () => {
      observer.disconnect();
      setFloating(false);
    };
  }, [listening]);
  return (
    <span ref={anchor} className={listening ? 'active-mic-anchor' : 'inline-flex'}>
      <button
        className={'secondary' + (listening ? ' listening' : '') + (listening && floating ? ' floating-mic' : '')}
        disabled={disabled}
        onClick={onClick}
      >
        {listening ? (
          <>
            <Square size={15} fill="currentColor" />
            Stop mic
            {floating && !!countdown && <span aria-hidden>· {countdown}s</span>}
          </>
        ) : (
          <>
            <Mic size={17} />
            {finishing ? 'Finishing…' : 'Speak'}
          </>
        )}
      </button>
    </span>
  );
}
