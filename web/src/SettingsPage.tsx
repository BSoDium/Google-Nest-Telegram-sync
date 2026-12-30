import { Trash2 } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { CrossFade } from '@/components/CrossFade'
import { FieldNote } from '@/components/FieldNote'
import { GlassLookRow } from '@/components/GlassLookRow'
import { GlassSelect } from '@/components/GlassSelect'
import { GlassSwitch } from '@/components/GlassSwitch'
import { Reveal } from '@/components/Reveal'
import { SegmentedChoice } from '@/components/SegmentedChoice'
import { StorageSlider } from '@/components/StorageSlider'
import { getGlassEngine } from '@/components/liquid-glass/engine'
import { toast } from '@/components/liquid-glass/glass-toast'
import { chooseGlassLook, testGlassSpeed, useGlassState } from '@/lib/solidGlass'
import { useRequestedValue } from '@/lib/useRequestedValue'
import { cn } from '@/lib/utils'
import { changeSettings, clearCache, type Quality, type SettingChanges, type Settings } from './api.ts'
import { DeleteDialog, type Deletion } from './DeleteDialog.tsx'
import { SectionPage } from './SectionPage.tsx'
import { PILL_BUTTON, Row } from './SettingRow.tsx'
import type { ServerSettings } from './useServerSettings.ts'
import { KEEP_CHOICES, keepLabel, sizeLabel } from './format.ts'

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
      <div className="divide-y divide-line rounded-3xl bg-surface px-4">{children}</div>
    </section>
  )
}

function ClearButton({ disabled, onClear }: { disabled: boolean; onClear: () => Promise<void> }) {
  const [clearing, setClearing] = useState(false)
  return (
    <button
      type="button"
      disabled={disabled || clearing}
      onClick={() => {
        setClearing(true)
        // A failure has been reported by then.
        void onClear().catch(() => undefined).finally(() => setClearing(false))
      }}
      className={`${PILL_BUTTON} inline-flex items-center gap-1.5`}
    >
      <Trash2 aria-hidden className="size-4" />
      {clearing ? 'Clearing…' : 'Clear'}
    </button>
  )
}

interface Props {
  server: ServerSettings
  playNext: boolean
  onPlayNextChange: (on: boolean) => void
  /** Shown where there is no tab bar to leave the page with. */
  onBack?: () => void
  /** On a large screen: in a panel, with the groups side by side. */
  panel?: boolean
  onClipsDeleted: () => void
}

export function SettingsPage({ server, playNext, onPlayNextChange, onBack, panel = false, onClipsDeleted }: Props) {
  const known = server.settings !== undefined
  const settings = server.settings ?? UNKNOWN
  const waiting = !server.fresh
  const [saving, setSaving] = useState(false)
  const [deletion, setDeletion] = useState<Deletion>()
  // Follows the slider before the server knows.
  const [draftGb, setDraftGb] = useState<number>()
  const cacheGb = draftGb ?? settings.cacheGb
  const glass = useGlassState()

  /** Reports a failure where it can be seen from anywhere on the page, and passes it on. */
  async function run<T>(action: () => Promise<T>): Promise<T> {
    setSaving(true)
    try {
      return await action()
    } catch (error) {
      console.warn('Could not save', error)
      toast.error("That wasn't saved", { id: 'not-saved', description: 'Try again in a moment.' })
      throw error
    } finally {
      setSaving(false)
    }
  }

  const save = (changes: SettingChanges) =>
    run(async () => {
      const answer = await changeSettings(changes)
      if ('deletes' in answer) setDeletion({ keepDays: changes.keepDays ?? null, deletes: answer.deletes })
      else server.replace(answer)
    }).catch(() => undefined).finally(() => setDraftGb(undefined))

  const quality = useRequestedValue(settings.quality, (next) => save({ quality: next }))

  const deleteClips = ({ keepDays, deletes }: Deletion) =>
    run(async () => {
      const answer = await changeSettings({ keepDays }, deletes)
      if ('deletes' in answer) {
        // More clips have passed that age since: the new number has to be agreed to as well.
        setDeletion({ keepDays, deletes: answer.deletes })
        throw new Error('The number of clips changed')
      }
      server.replace(answer)
      onClipsDeleted()
    })

  const telegramDays = settings.telegramKeepDays
  const telegramIsShorter = telegramDays !== null && (settings.keepDays === null || settings.keepDays > telegramDays)

  // It deletes bookmarked clips too, which this app would have kept.
  const telegramEndsBookmarks = telegramDays !== null && !telegramIsShorter

  const placed = (inPanel: string) => panel && inPanel

  return (
    <SectionPage title="Settings" onBack={onBack} panel={panel}>
        <div className="flex flex-col">
          <Reveal show={server.failed} marginBottom="1.5rem">
            <div role="alert" className="flex items-center justify-between gap-4 rounded-2xl bg-surface px-4 py-3 text-sm">
              <p>The server's settings couldn't be loaded, so they can't be changed right now.</p>
              <button type="button" onClick={server.load} className={PILL_BUTTON}>Try again</button>
            </div>
          </Reveal>

          {/* Side by side in the window: the clips, and beside them the storage with the playback below. */}
          <div className={panel ? 'grid grid-cols-2 gap-x-5 gap-y-4 [&_section]:flex [&_section]:h-full [&_section]:flex-col [&_section>div]:grow [&_section>div]:bg-neutral-200/50 dark:[&_section>div]:bg-neutral-600/25' : 'flex flex-col gap-6'}>
            <div aria-busy={!known} inert={!known} className={cn('settings-values', placed('row-span-2'))}>
                <Group title="Clips">
                  <Row
                    title="Keep clips"
                    description={
                      <CrossFade phase={settings.keepDays === null ? 'never' : 'deletes'}>
                        {settings.keepDays === null ? 'This app never deletes clips.' : 'Older ones are deleted, here and on Telegram. Bookmarked ones are kept.'}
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
                        onValueChange={(value) => save({ keepDays: value === FOREVER ? null : Number(value) })}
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
                    <Reveal show={telegramEndsBookmarks} marginTop="0.5rem">
                      <FieldNote tone="caution">
                        Telegram still deletes every clip after {keepLabel(telegramDays)}, bookmarked ones too, until you turn off auto-delete in the channel's settings there.
                      </FieldNote>
                    </Reveal>
                  </Row>
                  <Row title="Quality of new clips" description={<CrossFade phase={quality.shown}>{QUALITY_NOTES[quality.shown]}</CrossFade>}>
                    <SegmentedChoice
                      label="Quality of new clips"
                      value={quality.shown}
                      options={[{ value: 'original', label: 'Original' }, { value: '1080p', label: '1080p' }, { value: '720p', label: '720p' }]}
                      disabled={waiting}
                      className="-mx-2 mt-3 w-[calc(100%+1rem)]"
                      onValueChange={(value) => void quality.request(value as Quality)}
                    />
                  </Row>
                </Group>
            </div>

            <div className={cn(placed('col-start-2 row-start-2'))}>
              <Group title="Playback on this device">
                <Row
                  title="Autoplay"
                  description="When a clip ends, the next newer one starts."
                  control={<GlassSwitch label="Autoplay" checked={playNext} onCheckedChange={onPlayNextChange} />}
                />
              </Group>
            </div>
            <div aria-busy={!known} inert={!known} className={cn('settings-values', placed('col-start-2 row-start-1'))}>
                <Group title="Storage on the server">
                  <Row
                    title="Space for recent clips"
                    description={`New and recently watched clips open faster from here. ${sizeLabel(settings.diskFreeBytes)} free on the server.`}
                    control={
                      glass.look === 'solid' ? (
                        <GlassSelect
                          label="Space for recent clips"
                          value={String(settings.cacheGb)}
                          options={withCurrent(CACHE_CHOICES_GB, settings.cacheGb).map((gb) => ({ value: String(gb), label: `${gb} GB` }))}
                          disabled={saving}
                          loading={waiting}
                          className="w-34"
                          onValueChange={(value) => save({ cacheGb: Number(value) })}
                        />
                      ) : (
                        <span className="text-foreground/70 tabular-nums">{cacheGb} GB</span>
                      )
                    }
                  >
                    {glass.look === 'glass' && (
                      <div inert={waiting}>
                        <StorageSlider label="Space for recent clips, in GB" gigabytes={cacheGb} onShow={setDraftGb} onSave={(gb) => save({ cacheGb: gb })} />
                      </div>
                    )}
                  </Row>
                  <Row
                    title={`${sizeLabel(settings.cacheBytes)} in use`}
                    description="Clearing this deletes no clips. They stay on Telegram."
                    control={<ClearButton disabled={waiting || settings.cacheBytes === 0} onClear={() => run(async () => server.replace(await clearCache()))} />}
                  />
                </Group>
            </div>

            {getGlassEngine() && (
              <div className={cn(placed('col-span-2'))}>
                <Group title="Appearance">
                  <GlassLookRow {...glass} onChoose={chooseGlassLook} onTest={() => void testGlassSpeed()} />
                </Group>
              </div>
            )}
          </div>
        </div>
      <DeleteDialog deletion={deletion} onClose={() => setDeletion(undefined)} onConfirm={deleteClips} />
    </SectionPage>
  )
}
