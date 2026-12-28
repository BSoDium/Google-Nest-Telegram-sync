import { ChevronLeft } from 'lucide-react'
import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { GlassPill } from '@/components/GlassPill'
import { GlassSelect } from '@/components/GlassSelect'
import { GlassSwitch } from '@/components/GlassSwitch'
import { SegmentedChoice } from '@/components/SegmentedChoice'
import { getGlassEngine } from '@/components/liquid-glass/engine'
import type { GlassReason } from '@/lib/glassChoice'
import { chooseGlassLook, testGlassSpeed, useGlassState } from '@/lib/solidGlass'
import { changeSettings, clearCache, fetchSettings, type Quality, type SettingChanges, type Settings } from './api.ts'
import { clipCount, KEEP_CHOICES, keepLabel, sizeLabel } from './format.ts'

const CACHE_CHOICES_GB = [1, 2, 5, 10, 20]
const FOREVER = 'forever'

// Sizes measured on a daytime clip of this kind of camera.
const QUALITY_NOTES: Record<Quality, string> = {
  original: 'Exactly as the camera recorded it. About 25 MB a minute.',
  '1080p': 'Full resolution with a little less detail. About 6 MB a minute.',
  '720p': 'Loads fastest on a slow connection. About 4 MB a minute.',
}

const LOOK_NOTES: Record<GlassReason, string> = {
  fast: 'Liquid glass runs smoothly on this device.',
  slow: 'Liquid glass may stutter on this device.',
  transparency: 'This device is set to reduce transparency.',
  untested: 'Not tested on this device yet.',
}

const BUTTON = 'h-9 shrink-0 rounded-full bg-foreground/8 px-4 text-sm font-semibold hover:bg-foreground/12 disabled:opacity-50'

/** Adds the current value to the choices when it is not one of them, as it can also be set on the server. */
const withCurrent = (choices: number[], current: number) => [...new Set([...choices, current])].sort((a, b) => a - b)

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section aria-label={title}>
      <h2 className="px-4 pb-2 font-semibold">{title}</h2>
      <div className="divide-y divide-line rounded-2xl bg-surface px-4">{children}</div>
    </section>
  )
}

function Row({ title, description, control, children }: { title: string; description?: ReactNode; control?: ReactNode; children?: ReactNode }) {
  return (
    <div className="py-3.5">
      <div className="flex min-h-8 items-center justify-between gap-4">
        <p className="font-medium">{title}</p>
        {control}
      </div>
      {description && <p className="mt-1 text-sm text-foreground/70">{description}</p>}
      {children}
    </div>
  )
}

function ConfirmDeletion({ deletes, keepDays, onCancel, onConfirm }: { deletes: number; keepDays: number | null; onCancel: () => void; onConfirm: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const title = useId()
  useEffect(() => dialog.current?.showModal(), [])
  return (
    <dialog ref={dialog} aria-labelledby={title} data-glass-skip="" onClose={onCancel} className="m-auto w-[calc(100%-2rem)] max-w-sm rounded-3xl bg-background p-6 text-foreground">
      <h2 id={title} className="text-lg font-semibold">Delete {clipCount(deletes)}?</h2>
      <p className="mt-2 text-sm text-foreground/70">
        {deletes === 1 ? 'It is' : 'They are'} older than {keepLabel(keepDays)}. {deletes === 1 ? 'It' : 'They'} will be deleted from Telegram too, and can't be brought back.
      </p>
      <div className="mt-6 flex justify-end gap-2">
        <button type="button" onClick={onCancel} className={`${BUTTON} h-10`}>Keep {deletes === 1 ? 'it' : 'them'}</button>
        <button type="button" onClick={onConfirm} className="h-10 rounded-full bg-destructive px-4 text-sm font-semibold text-white">Delete {clipCount(deletes)}</button>
      </div>
    </dialog>
  )
}

interface Props {
  playNext: boolean
  onPlayNextChange: (on: boolean) => void
  onClose: () => void
  onClipsDeleted: () => void
}

export function SettingsPage({ playNext, onPlayNextChange, onClose, onClipsDeleted }: Props) {
  const [settings, setSettings] = useState<Settings>()
  const [loadFailed, setLoadFailed] = useState(false)
  const [saving, setSaving] = useState(false)
  const [problem, setProblem] = useState<string>()
  const [question, setQuestion] = useState<{ keepDays: number | null; deletes: number }>()
  const glass = useGlassState()
  const back = useRef<HTMLButtonElement>(null)

  const load = () => {
    setLoadFailed(false)
    fetchSettings().then(setSettings, (error: unknown) => {
      console.warn('Could not load the settings', error)
      setLoadFailed(true)
    })
  }
  useEffect(() => {
    load()
    back.current?.focus({ preventScroll: true })
  }, [])

  async function run(action: () => Promise<void>) {
    setSaving(true)
    setProblem(undefined)
    try {
      await action()
    } catch (error) {
      console.warn('Could not save', error)
      setProblem("That wasn't saved. Check that Tailscale is on, then try again.")
    } finally {
      setSaving(false)
    }
  }

  const save = (changes: SettingChanges, confirmedDeletes?: number) =>
    run(async () => {
      const answer = await changeSettings(changes, confirmedDeletes)
      if ('deletes' in answer) return setQuestion({ keepDays: changes.keepDays ?? null, deletes: answer.deletes })
      setSettings(answer)
      if (confirmedDeletes) onClipsDeleted()
    })

  const telegramDays = settings?.telegramKeepDays ?? null
  const telegramIsShorter = settings !== undefined && telegramDays !== null && (settings.keepDays === null || settings.keepDays > telegramDays)

  return (
    <main data-glass-skip="" className="fixed inset-0 z-30 overflow-x-hidden overflow-y-auto overscroll-contain bg-background">
      <div className="mx-auto max-w-2xl px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(3rem,env(safe-area-inset-bottom))]">
        <header className="flex items-center gap-3 pt-1 pb-6">
          <GlassPill>
            <button ref={back} type="button" data-glass-skip="" aria-label="Back to clips" onClick={onClose} className="relative flex size-12 items-center justify-center rounded-full">
              <ChevronLeft aria-hidden className="size-6" />
            </button>
          </GlassPill>
          <h1 className="text-2xl font-semibold">Settings</h1>
        </header>

        {problem && <p role="alert" className="mb-6 rounded-2xl bg-destructive/10 px-4 py-3 text-sm">{problem}</p>}

        <div className="flex flex-col gap-6">
          {settings ? (
            <Group title="Clips">
              <Row
                title="Keep clips"
                description={settings.keepDays === null ? 'This app never deletes clips.' : 'Older ones are deleted, here and on Telegram.'}
                control={
                  <GlassSelect
                    label="Keep clips"
                    value={String(settings.keepDays ?? FOREVER)}
                    options={(settings.keepDays === null ? KEEP_CHOICES : [...withCurrent(KEEP_CHOICES.filter((days) => days !== null), settings.keepDays), null]).map((days) => ({ value: String(days ?? FOREVER), label: keepLabel(days) }))}
                    disabled={saving || !settings.canExpire}
                    className="w-34"
                    onValueChange={(value) => void save({ keepDays: value === FOREVER ? null : Number(value) })}
                  />
                }
              >
                {!settings.canExpire && <p className="mt-2 text-sm text-warning">This can't be changed while Telegram isn't connected.</p>}
                {telegramIsShorter && (
                  <p className="mt-2 text-sm text-warning">
                    Your Telegram channel deletes clips after {keepLabel(telegramDays)} by itself. To keep new clips longer, turn off auto-delete in the channel's settings on Telegram.
                  </p>
                )}
              </Row>
              <Row title="Quality of new clips" description={QUALITY_NOTES[settings.quality]}>
                <SegmentedChoice
                  label="Quality of new clips"
                  value={settings.quality}
                  options={[{ value: 'original', label: 'Original' }, { value: '1080p', label: '1080p' }, { value: '720p', label: '720p' }]}
                  disabled={saving}
                  className="mt-3"
                  onValueChange={(value) => void save({ quality: value as Quality })}
                />
              </Row>
            </Group>
          ) : (
            <p role="status" className="rounded-2xl bg-surface px-4 py-6 text-center text-sm text-muted">
              {loadFailed ? <button type="button" onClick={load} className="font-medium text-foreground underline underline-offset-4">Could not load the server's settings. Try again</button> : 'Loading settings…'}
            </p>
          )}

          <Group title="Playback on this device">
            <Row
              title="Autoplay"
              description="When a clip ends, the next newer one starts."
              control={<GlassSwitch label="Autoplay" checked={playNext} onCheckedChange={onPlayNextChange} />}
            />
          </Group>

          {settings && (
            <Group title="Storage on the server">
              <Row
                title="Space for recent clips"
                description={`New and recently watched clips open faster from here. ${sizeLabel(settings.diskFreeBytes)} free on the server.`}
                control={
                  <GlassSelect
                    label="Space for recent clips"
                    value={String(settings.cacheGb)}
                    options={withCurrent(CACHE_CHOICES_GB, settings.cacheGb).map((gb) => ({ value: String(gb), label: `${gb} GB` }))}
                    disabled={saving}
                    className="w-34"
                    onValueChange={(value) => void save({ cacheGb: Number(value) })}
                  />
                }
              />
              <Row
                title={`${sizeLabel(settings.cacheBytes)} in use`}
                description="Clearing this deletes no clips. They stay on Telegram."
                control={<button type="button" disabled={saving || settings.cacheBytes === 0} onClick={() => void run(async () => setSettings(await clearCache()))} className={BUTTON}>Clear</button>}
              />
            </Group>
          )}

          {getGlassEngine() && (
            <Group title="Look on this device">
              <Row
                title="Menus and buttons"
                description={glass.testing ? 'Testing liquid glass on this device…' : LOOK_NOTES[glass.reason]}
                control={glass.reason !== 'transparency' && <button type="button" disabled={glass.testing} onClick={() => void testGlassSpeed()} className={BUTTON}>{glass.reason === 'untested' ? 'Test' : 'Test again'}</button>}
              >
                <SegmentedChoice
                  label="Menus and buttons"
                  value={glass.look}
                  options={[{ value: 'glass', label: 'Liquid glass' }, { value: 'solid', label: 'Solid' }]}
                  className="mt-3"
                  onValueChange={(value) => chooseGlassLook(value as 'glass' | 'solid')}
                />
              </Row>
            </Group>
          )}
        </div>
      </div>
      {question && (
        <ConfirmDeletion
          {...question}
          onCancel={() => setQuestion(undefined)}
          onConfirm={() => {
            setQuestion(undefined)
            void save({ keepDays: question.keepDays }, question.deletes)
          }}
        />
      )}
    </main>
  )
}
