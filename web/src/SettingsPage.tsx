import { ChevronLeft } from 'lucide-react'
import { useIsPresent } from 'motion/react'
import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { CrossFade } from '@/components/CrossFade'
import { FieldNote } from '@/components/FieldNote'
import { GlassLookRow } from '@/components/GlassLookRow'
import { GlassPill } from '@/components/GlassPill'
import { GlassSelect } from '@/components/GlassSelect'
import { GlassSwitch } from '@/components/GlassSwitch'
import { Reveal } from '@/components/Reveal'
import { SegmentedChoice } from '@/components/SegmentedChoice'
import { getGlassEngine } from '@/components/liquid-glass/engine'
import { chooseGlassLook, testGlassSpeed, useGlassState } from '@/lib/solidGlass'
import { changeSettings, clearCache, type Quality, type SettingChanges, type Settings } from './api.ts'
import { Modal } from './Modal.tsx'
import { PILL_BUTTON, Row } from './SettingRow.tsx'
import type { ServerSettings } from './useServerSettings.ts'
import { clipCount, KEEP_CHOICES, keepLabel, sizeLabel } from './format.ts'

const CACHE_CHOICES_GB = [1, 2, 5, 10, 20]
const FOREVER = 'forever'

// Sizes measured on a daytime clip of this kind of camera.
const QUALITY_NOTES: Record<Quality, string> = {
  original: 'Exactly as the camera recorded it. About 25 MB a minute.',
  '1080p': 'Full resolution with a little less detail. About 6 MB a minute.',
  '720p': 'Loads fastest on a slow connection. About 4 MB a minute.',
}

/** Gives the page its layout on a device's first visit. The values themselves stay hidden. */
const UNKNOWN: Settings = { keepDays: 90, quality: 'original', cacheGb: 5, telegramKeepDays: null, canExpire: true, cacheBytes: 0, diskFreeBytes: 0 }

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

function ConfirmDeletion({ titleId, deletes, keepDays, onCancel, onConfirm }: { titleId: string; deletes: number; keepDays: number | null; onCancel: () => void; onConfirm: () => void }) {
  return (
    <>
      <h2 id={titleId} className="text-lg font-semibold">Delete {clipCount(deletes)}?</h2>
      <p className="mt-2 text-sm text-foreground/70">
        {deletes === 1 ? 'It is' : 'They are'} older than {keepLabel(keepDays)}. {deletes === 1 ? 'It' : 'They'} will be deleted from Telegram too, and can't be brought back.
      </p>
      <div className="mt-6 flex justify-end gap-2">
        <button type="button" onClick={onCancel} className={`${PILL_BUTTON} h-10`}>Keep {deletes === 1 ? 'it' : 'them'}</button>
        <button type="button" onClick={onConfirm} className="press h-10 rounded-full bg-destructive px-4 text-sm font-semibold text-white">Delete {clipCount(deletes)}</button>
      </div>
    </>
  )
}

interface Props {
  server: ServerSettings
  playNext: boolean
  onPlayNextChange: (on: boolean) => void
  onClose: () => void
  onClipsDeleted: () => void
}

export function SettingsPage({ server, playNext, onPlayNextChange, onClose, onClipsDeleted }: Props) {
  const known = server.settings !== undefined
  const settings = server.settings ?? UNKNOWN
  const waiting = !server.fresh
  const [saving, setSaving] = useState(false)
  const [problem, setProblem] = useState<string>()
  const [question, setQuestion] = useState<{ keepDays: number | null; deletes: number }>()
  const glass = useGlassState()
  const back = useRef<HTMLButtonElement>(null)
  const present = useIsPresent()
  const questionTitle = useId()

  useEffect(() => {
    if (present) back.current?.focus({ preventScroll: true })
  }, [present])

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
      server.replace(answer)
      if (confirmedDeletes) onClipsDeleted()
    })

  const telegramDays = settings.telegramKeepDays
  const telegramIsShorter = telegramDays !== null && (settings.keepDays === null || settings.keepDays > telegramDays)

  return (
    <main data-glass-skip="" className="absolute inset-0 overflow-x-hidden overflow-y-auto overscroll-contain bg-background">
      <div className="mx-auto max-w-2xl px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(3rem,env(safe-area-inset-bottom))]">
        <header className="flex items-center gap-3 pt-1 pb-6">
          <GlassPill>
            <button ref={back} type="button" data-glass-skip="" aria-label="Back to clips" onClick={onClose} className="press relative flex size-12 items-center justify-center rounded-full">
              <ChevronLeft aria-hidden className="size-6" />
            </button>
          </GlassPill>
          <h1 className="text-2xl font-semibold">Settings</h1>
        </header>

        <Reveal show={problem !== undefined} marginBottom="1.5rem">
          <p role="alert" className="rounded-2xl bg-destructive/10 px-4 py-3 text-sm">{problem}</p>
        </Reveal>

        <div className="flex flex-col">
          <Reveal show={server.failed} marginBottom="1.5rem">
            <div role="alert" className="flex items-center justify-between gap-4 rounded-2xl bg-surface px-4 py-3 text-sm">
              <p>The server can't be reached, so its settings can't be changed right now.</p>
              <button type="button" onClick={server.load} className={PILL_BUTTON}>Try again</button>
            </div>
          </Reveal>

          <div aria-busy={!known} inert={!known} className="settings-values">
              <Group title="Clips">
                <Row
                  title="Keep clips"
                  description={
                    <CrossFade phase={settings.keepDays === null ? 'never' : 'deletes'}>
                      {settings.keepDays === null ? 'This app never deletes clips.' : 'Older ones are deleted, here and on Telegram.'}
                    </CrossFade>
                  }
                  control={
                    <GlassSelect
                      label="Keep clips"
                      value={String(settings.keepDays ?? FOREVER)}
                      options={(settings.keepDays === null ? KEEP_CHOICES : [...withCurrent(KEEP_CHOICES.filter((days) => days !== null), settings.keepDays), null]).map((days) => ({ value: String(days ?? FOREVER), label: keepLabel(days) }))}
                      disabled={saving || !settings.canExpire}
                      loading={waiting}
                      className="w-34"
                      onValueChange={(value) => void save({ keepDays: value === FOREVER ? null : Number(value) })}
                    />
                  }
                >
                  <Reveal show={!settings.canExpire} marginTop="0.5rem">
                    <FieldNote tone="caution">This can't be changed while Telegram isn't connected.</FieldNote>
                  </Reveal>
                  <Reveal show={telegramIsShorter} marginTop="0.5rem">
                    <FieldNote tone="caution">
                      Your Telegram channel deletes clips after {keepLabel(telegramDays)} by itself. To keep new clips longer, turn off auto-delete in the channel's settings on Telegram.
                    </FieldNote>
                  </Reveal>
                </Row>
                <Row title="Quality of new clips" description={<CrossFade phase={settings.quality}>{QUALITY_NOTES[settings.quality]}</CrossFade>}>
                  <SegmentedChoice
                    label="Quality of new clips"
                    value={settings.quality}
                    options={[{ value: 'original', label: 'Original' }, { value: '1080p', label: '1080p' }, { value: '720p', label: '720p' }]}
                    disabled={saving || waiting}
                    className="-mx-2 mt-3 w-[calc(100%+1rem)]"
                    onValueChange={(value) => void save({ quality: value as Quality })}
                  />
                </Row>
              </Group>
          </div>

          <div className="mt-6">
            <Group title="Playback on this device">
              <Row
                title="Autoplay"
                description="When a clip ends, the next newer one starts."
                control={<GlassSwitch label="Autoplay" checked={playNext} onCheckedChange={onPlayNextChange} />}
              />
            </Group>
          </div>

          <div aria-busy={!known} inert={!known} className="settings-values mt-6">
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
                      loading={waiting}
                      className="w-34"
                      onValueChange={(value) => void save({ cacheGb: Number(value) })}
                    />
                  }
                />
                <Row
                  title={`${sizeLabel(settings.cacheBytes)} in use`}
                  description="Clearing this deletes no clips. They stay on Telegram."
                  control={<button type="button" disabled={saving || waiting || settings.cacheBytes === 0} onClick={() => void run(async () => server.replace(await clearCache()))} className={PILL_BUTTON}>Clear</button>}
                />
              </Group>
          </div>

          {getGlassEngine() && (
            <div className="mt-6">
              <Group title="Appearance">
                <GlassLookRow {...glass} onChoose={chooseGlassLook} onTest={() => void testGlassSpeed()} />
              </Group>
            </div>
          )}
        </div>
      </div>
      <Modal open={question !== undefined && present} onClose={() => setQuestion(undefined)} labelledBy={questionTitle} className="w-[calc(100%-2rem)] max-w-sm rounded-3xl p-6">
        {question && (
          <ConfirmDeletion
            {...question}
            titleId={questionTitle}
            onCancel={() => setQuestion(undefined)}
            onConfirm={() => {
              setQuestion(undefined)
              void save({ keepDays: question.keepDays }, question.deletes)
            }}
          />
        )}
      </Modal>
    </main>
  )
}
