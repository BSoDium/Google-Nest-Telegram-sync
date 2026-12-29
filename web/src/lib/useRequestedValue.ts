import { useRef, useState } from 'react';

/**
 * What a control shows while its change is being saved. The requested value is
 * held until the save settles, then dropped, so a refused change moves the
 * control back to what the server holds.
 *
 * A change made during a save is sent once that save settles, so the last one wins.
 */
export function useRequestedValue<T>(value: T, onChange: (value: T) => void | Promise<unknown>) {
  const [requested, setRequested] = useState<T | null>(null);
  const latest = useRef(value);
  const saving = useRef(false);

  async function request(next: T): Promise<void> {
    latest.current = next;
    setRequested(next);
    if (saving.current) return;
    saving.current = true;
    try {
      let sent: T;
      do {
        sent = latest.current;
        await onChange(sent);
      } while (latest.current !== sent);
    } finally {
      saving.current = false;
      setRequested(null);
    }
  }

  return { shown: requested ?? value, saving: requested !== null, request };
}
