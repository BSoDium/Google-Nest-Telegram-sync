import { onServerBack } from './serverReachability';

// A server that restarts for an update can do so between two requests, and is then never noticed to be away.
const CHECK_MS = 5 * 60_000;
const BUILT_FILE = /(?:src|href)="(\/assets\/[^"]+)"/g;

/** The built files a page names. Their names hold a hash of their contents, so another list means another build. */
export function builtFiles(html: string): string {
  return [...html.matchAll(BUILT_FILE)].map(([, path]) => path).sort().join('\n');
}

/**
 * Calls back once the server offers another build of the app than `running`. It looks at the start, since the app may
 * have opened from its stored copy, when the server is back, when the app comes back to the front, and now and then.
 * A server update that leaves the app itself unchanged is not reported.
 */
export function watchForUpdate(running: string, onUpdate: () => void): () => void {
  let stopped = false;

  async function check(): Promise<void> {
    if (document.visibilityState !== 'visible') return;
    try {
      const response = await fetch('/', { cache: 'no-store' });
      if (!response.ok) return;
      const offered = builtFiles(await response.text());
      // A page without built files is not this app: a proxy's sign-in page, say.
      if (!stopped && offered !== '' && offered !== running) onUpdate();
    } catch (error: unknown) {
      console.warn('Could not look for an update', error);
    }
  }

  const look = () => void check();
  look();
  const timer = setInterval(look, CHECK_MS);
  const stopListening = onServerBack(look);
  document.addEventListener('visibilitychange', look);
  return () => {
    stopped = true;
    clearInterval(timer);
    stopListening();
    document.removeEventListener('visibilitychange', look);
  };
}
