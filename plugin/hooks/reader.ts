export const READ_PANE = 'prismantis-read'
export const LIVE = -1

export type ReaderSpot = { index: number; count: number; live: boolean }

export const readerSpot = (count: number, at: number): ReaderSpot => {
  if (count === 0) return { index: LIVE, count, live: true }
  const live = at === LIVE || at >= count - 1
  return { index: live ? count - 1 : Math.max(0, at), count, live }
}

export const stepReader = (spot: ReaderSpot, step: 1 | -1): number => {
  if (spot.count === 0) return LIVE
  const next = spot.index + step
  return next >= spot.count - 1 ? LIVE : Math.max(0, next)
}

export const readerTitle = (spot: ReaderSpot): string =>
  spot.count === 0 ? 'no replies yet' : `reply ${spot.index + 1} / ${spot.count}${spot.live ? ' · live' : ''}`
