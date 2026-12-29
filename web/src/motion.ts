/*
 * How everything in this app moves. Three ideas:
 * - Pages glide: a spring without a bounce, since overshooting would uncover what is behind them.
 * - Small things (dialogs, the marker) pop: the light bounce of the glass menus.
 * - Text and pictures fade.
 * Leaving is always quicker than arriving. What only needs CSS uses the matching variables in index.css.
 */
export const GLIDE = { type: 'spring', visualDuration: 0.36, bounce: 0 } as const
export const POP = { type: 'spring', visualDuration: 0.32, bounce: 0.28 } as const

export const FADE_IN = { duration: 0.28, ease: [0.22, 1, 0.36, 1] } as const
export const FADE_OUT = { duration: 0.14, ease: 'easeIn' } as const
/** For what takes the place of something that is still fading out. */
export const FADE_IN_AFTER = { ...FADE_IN, delay: 0.1 } as const

/** Height that opens or closes between other things. */
export const SPACE = { duration: 0.3, ease: [0.32, 0.72, 0, 1] } as const
/** Closing waits a moment, so that the contents fade before they are cut off. */
export const SPACE_AWAY = { ...SPACE, delay: 0.05 } as const

export const NONE = { duration: 0 } as const

/** How far text rises as it fades in. */
export const RISE_PX = 6
