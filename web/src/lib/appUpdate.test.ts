import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { builtFiles, watchForUpdate } from './appUpdate';
import { reportServerBack } from './serverReachability';

const page = (hash: string) => `<link rel="stylesheet" crossorigin href="/assets/index-${hash}.css"><script type="module" crossorigin src="/assets/index-${hash}.js"></script>`;

let served: () => Response;
let stop: () => void;
const onUpdate = vi.fn();
const settle = () => new Promise((resolve) => setTimeout(resolve));

beforeEach(async () => {
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.stubGlobal('document', Object.assign(new EventTarget(), { visibilityState: 'visible' }));
  vi.stubGlobal('fetch', async () => served());
  onUpdate.mockClear();
  served = () => new Response(page('old'));
  stop = watchForUpdate(builtFiles(page('old')), onUpdate);
  await settle();
});

afterEach(() => {
  stop();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

test('reports another build once the server is back', async () => {
  expect(onUpdate).not.toHaveBeenCalled();
  served = () => new Response(page('new'));
  reportServerBack();
  await settle();
  expect(onUpdate).toHaveBeenCalledOnce();
});

test('reports another build when the app comes back to the front', async () => {
  served = () => new Response(page('new'));
  document.dispatchEvent(new Event('visibilitychange'));
  await settle();
  expect(onUpdate).toHaveBeenCalledOnce();
});

test('stays silent for the same build, an error page, a page that is not the app, and a dropped request', async () => {
  const answers = [
    () => new Response(page('old')),
    () => new Response(page('new'), { status: 502 }),
    () => new Response('<h1>Sign in</h1>'),
    () => {
      throw new Error('offline');
    },
  ];
  for (const answer of answers) {
    served = answer;
    reportServerBack();
    await settle();
  }
  expect(onUpdate).not.toHaveBeenCalled();
});

test('reports nothing after it was stopped', async () => {
  served = () => new Response(page('new'));
  reportServerBack();
  stop();
  await settle();
  expect(onUpdate).not.toHaveBeenCalled();
});
