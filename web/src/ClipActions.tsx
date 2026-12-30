import { Bookmark, BookmarkCheck, CheckCheck, ChevronDown, ChevronUp, CircleCheck, Download, Ellipsis, ListVideo, Share2, Trash2 } from 'lucide-react'
import { Menu } from '@ui-sdk/react/menu'
import { useState, type ReactNode } from 'react'
import { canShareVideos } from './shareVideo.ts'
import { GlassButtonGroup, GlassButtonGroupItem, GlassButtonGroupSeparator } from '@/components/liquid-glass/glass-button-group'
import { GlassDropdownMenu, GlassDropdownMenuContent, GlassDropdownMenuItem, GlassDropdownMenuSeparator, GlassDropdownMenuTrigger } from '@/components/liquid-glass/glass-dropdown-menu'
import { useSolidGlass } from '@/lib/solidGlass'
import { cn } from '@/lib/utils'

export const SOLID_BAR = 'flex shrink-0 items-center rounded-full border border-black/10 bg-white p-1 dark:border-white/15 dark:bg-[#1c1c1e]'
export const SOLID_ITEM = 'press flex size-10 items-center justify-center rounded-full hover:bg-foreground/8 disabled:opacity-40'
const SOLID_MENU = 'origin-top-right transition-[opacity,scale] duration-(--quick) ease-(--soft) data-starting-style:scale-95 data-starting-style:opacity-0 data-ending-style:scale-95 data-ending-style:opacity-0 border border-black/10 bg-white text-foreground! shadow-lg dark:border-white/15 dark:bg-[#1c1c1e]'

interface Props {
  onShare: () => void
  onDownload: () => void
  /** Undefined for a clip that is one video. */
  onShowParts: (() => void) | undefined
  /** The moment that is showing has a bookmark. */
  marked: boolean
  onMark: () => void
  onShowBookmarks: () => void
  onSelect: () => void
  /** Undefined while no clip is marked as new. */
  onAllSeen: (() => void) | undefined
  onNewer: (() => void) | undefined
  onOlder: (() => void) | undefined
  /** Undefined while Telegram, which has the clip, is not connected. */
  onDelete: (() => void) | undefined
}

export const markLabel = (marked: boolean) => (marked ? 'Remove bookmark' : 'Bookmark this moment')

export function ClipActions({ onShare, onDownload, onShowParts, marked, onMark, onShowBookmarks, onSelect, onAllSeen, onOlder, onNewer, onDelete }: Props) {
  const solid = useSolidGlass()
  // The menu lines up with all of the buttons, not only with the one that opens it.
  const [bar, setBar] = useState<HTMLDivElement | null>(null)
  const mark = { 'aria-label': markLabel(marked), title: `${markLabel(marked)} (B)`, onClick: onMark }
  const markIcon = <Bookmark aria-hidden className={cn('size-4.5 transition-[fill] duration-(--quick)', marked ? 'fill-brand text-brand' : 'fill-transparent')} />
  const older = { 'aria-label': 'Older clip', title: 'Older clip (J)', disabled: !onOlder, onClick: onOlder }
  const newer = { 'aria-label': 'Newer clip', title: 'Newer clip (K)', disabled: !onNewer, onClick: onNewer }
  const more = { 'aria-label': 'More', title: 'More' }

  // An array rather than a fragment: the kit brings in one child after another.
  const items = [
    <GlassDropdownMenuItem key="bookmarks" onSelect={onShowBookmarks}><BookmarkCheck aria-hidden />All bookmarks</GlassDropdownMenuItem>,
    <GlassDropdownMenuItem key="select" onSelect={onSelect}><CircleCheck aria-hidden />Select clips</GlassDropdownMenuItem>,
    onAllSeen && <GlassDropdownMenuItem key="seen" onSelect={onAllSeen}><CheckCheck aria-hidden />Mark all as seen</GlassDropdownMenuItem>,
    <GlassDropdownMenuSeparator key="line" />,
    canShareVideos && <GlassDropdownMenuItem key="share" onSelect={onShare}><Share2 aria-hidden />Share</GlassDropdownMenuItem>,
    <GlassDropdownMenuItem key="download" onSelect={onDownload}><Download aria-hidden />Download</GlassDropdownMenuItem>,
    onShowParts && <GlassDropdownMenuItem key="parts" onSelect={onShowParts}><ListVideo aria-hidden />Show parts</GlassDropdownMenuItem>,
    <GlassDropdownMenuItem key="delete" destructive disabled={!onDelete} onSelect={onDelete} className="data-disabled:opacity-40"><Trash2 aria-hidden />Delete clip</GlassDropdownMenuItem>,
  ]

  if (solid) {
    return (
      <Menu>
        <div ref={setBar} role="group" aria-label="Clip" className={SOLID_BAR}>
          <button type="button" {...mark} className={SOLID_ITEM}>{markIcon}</button>
          <GlassDropdownMenuTrigger asChild><button type="button" {...more} className={SOLID_ITEM}><Ellipsis aria-hidden className="size-5" /></button></GlassDropdownMenuTrigger>
          <button type="button" {...older} className={SOLID_ITEM}><ChevronDown aria-hidden className="size-5" /></button>
          <button type="button" {...newer} className={SOLID_ITEM}><ChevronUp aria-hidden className="size-5" /></button>
        </div>
        <GlassDropdownMenuContent anchor={bar} align="end" sideOffset={8} className={SOLID_MENU}>{items}</GlassDropdownMenuContent>
      </Menu>
    )
  }
  const item = (props: object, icon: ReactNode) => <GlassButtonGroupItem {...props} className="w-10 px-0! [&_svg]:size-5!">{icon}</GlassButtonGroupItem>
  return (
    <GlassDropdownMenu tempo="quick">
      <div ref={setBar} className="flex">
        <GlassButtonGroup size="lg" aria-label="Clip">
          {item(mark, markIcon)}
          <GlassDropdownMenuTrigger asChild>{item(more, <Ellipsis aria-hidden />)}</GlassDropdownMenuTrigger>
          <GlassButtonGroupSeparator />
          {item(older, <ChevronDown aria-hidden />)}
          {item(newer, <ChevronUp aria-hidden />)}
        </GlassButtonGroup>
      </div>
      <GlassDropdownMenuContent anchor={bar} align="end">{items}</GlassDropdownMenuContent>
    </GlassDropdownMenu>
  )
}
