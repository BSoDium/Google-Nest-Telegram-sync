import { forgetFootage } from './api.ts'

const KEY = 'last-deleted-at'

/**
 * Browsers keep the videos and pictures they have shown for a few days. When a clip was deleted since
 * this one last looked, on any device, it drops them all: it can't be asked to drop only one.
 */
export async function dropDeletedFootage(lastDeletedAt: number | null): Promise<void> {
  if (lastDeletedAt === null) return
  try {
    if (localStorage.getItem(KEY) === String(lastDeletedAt)) return
    await forgetFootage()
    localStorage.setItem(KEY, String(lastDeletedAt))
  } catch (error) {
    // Tried again with the next refresh.
    console.warn('Could not drop deleted footage from this device', error)
  }
}
