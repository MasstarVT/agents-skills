import type { ContextFill, Step } from '../types'
import { compactTokens } from './bar'
import { summarize } from './plan'

// The Projects page draws no mod UI, only the messages a thread posts, so there
// the progress goes out as one line of text under each message.

const CELLS = 10

export const textBar = (fraction: number) => {
  const share = Math.min(1, Math.max(0, fraction))
  const filled = Math.round(share * CELLS)

  return '▰'.repeat(filled) + '▱'.repeat(CELLS - filled)
}

export const progressLine = (steps: Step[], fill: ContextFill | null) => {
  const parts: string[] = []

  if (steps.length > 0) {
    const progress = summarize(steps)
    const percent = Math.round(progress.fraction * 100)
    parts.push(`${progress.heading} ${textBar(progress.fraction)} ${percent}%`)
  }

  if (fill) {
    const used = `${compactTokens(fill.tokens)} / ${compactTokens(fill.window)}`
    parts.push(
      `Context ${textBar(fill.percent / 100)} ${fill.percent}% · ${used}`,
    )
  }

  return parts.length === 0 ? null : parts.join('  ·  ')
}

export const withLine = (message: string, line: string) =>
  `${message.trimEnd()}\n\n${line}`
