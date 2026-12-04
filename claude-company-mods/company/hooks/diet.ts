// The context diet's pure logic: no `$`, no I/O, no state (its counts are in the ledger).

export const READ_BYTES = 256 * 1024
export const READ_LINES = 600
export const GREP_LINES = 200

const NOT_TEXT = /\.(pdf|ipynb|png|jpe?g|gif|webp|bmp|svg|ico|tiff?|heic|heif|avif)$/i

// True when a Read of this file should be capped: text, and larger than 256 KB.
export function shouldCapRead(path: unknown, size: unknown): boolean {
  if (typeof path !== 'string' || typeof size !== 'number') return false
  if (NOT_TEXT.test(path)) return false
  return size > READ_BYTES
}

export function readNote(size: number): string {
  return `[company-diet] This file is ${Math.round(size / 1024)} KB; only its first ${READ_LINES} lines were read to protect the context. Read further with offset/limit, or delegate full reading or searching of it to the scout subagent.`
}
