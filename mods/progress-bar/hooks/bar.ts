export type Gradient = readonly [from: string, to: string]

export const TASK_LOOK: Gradient = ['#EFB08C', '#D97757']
export const DONE_LOOK: Gradient = ['#86D3A5', '#3FA46A']
export const FULL_LOOK: Gradient = ['#F39A8A', '#D64545']

const CALM_LOOK: Gradient = ['#72CDBB', '#3E9E8E']
const WARM_LOOK: Gradient = ['#F5CE6B', '#E09F3E']

export const contextLook = (percent: number): Gradient => {
  if (percent >= 80) return FULL_LOOK

  return percent >= 60 ? WARM_LOOK : CALM_LOOK
}

export const BAR_HEIGHT = 6

// The drawing is wider than its slot, which squeezes it sideways by about this
// much, so the corners are drawn wide to come out round.
const SQUEEZE = 2.4

type BarSvg = {
  id: string
  fraction: number
  look: Gradient
  width: number
  isLive: boolean
}

export const barSvg = ({ id, fraction, look, width, isLive }: BarSvg) => {
  const ry = BAR_HEIGHT / 2
  const rx = ry * SQUEEZE
  const shape = `height="${BAR_HEIGHT}" rx="${rx}" ry="${ry}"`
  const share = Math.min(1, Math.max(0, fraction))
  const fill = share === 0 ? 0 : Math.max(rx * 2, Math.round(width * share))
  const gleam = Math.round(width / 4)

  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${BAR_HEIGHT}"`,
    ` viewBox="0 0 ${width} ${BAR_HEIGHT}" preserveAspectRatio="none"`,
    ` style="display:block;width:100%;height:100%">`,
    `<defs>`,
    `<linearGradient id="${id}-fill">`,
    `<stop offset="0" stop-color="${look[0]}"/>`,
    `<stop offset="1" stop-color="${look[1]}"/>`,
    `</linearGradient>`,
    `<linearGradient id="${id}-gleam">`,
    `<stop offset="0" stop-color="#fff" stop-opacity="0"/>`,
    `<stop offset=".5" stop-color="#fff" stop-opacity=".55"/>`,
    `<stop offset="1" stop-color="#fff" stop-opacity="0"/>`,
    `</linearGradient>`,
    `<clipPath id="${id}-clip"><rect width="${fill}" ${shape}/></clipPath>`,
    `</defs>`,
    `<rect width="${width}" ${shape} fill="#8a8a8a" fill-opacity=".24"/>`,
    fill > 0 ? `<rect width="${fill}" ${shape} fill="url(#${id}-fill)"/>` : '',
    isLive && fill > 0
      ? [
          `<g clip-path="url(#${id}-clip)">`,
          `<rect x="${-gleam}" width="${gleam}" height="${BAR_HEIGHT}" fill="url(#${id}-gleam)">`,
          `<animate attributeName="x" from="${-gleam}" to="${fill}" dur="1.8s" repeatCount="indefinite"/>`,
          `</rect>`,
          `</g>`,
        ].join('')
      : '',
    `</svg>`,
  ].join('')
}

const channels = (hex: string) =>
  [1, 3, 5].map(at => parseInt(hex.slice(at, at + 2), 16))

const mix = ([from, to]: Gradient, amount: number) => {
  const end = channels(to)
  const blended = channels(from).map((value, at) =>
    Math.round(value + ((end[at] ?? value) - value) * amount),
  )

  return `#${blended.map(value => value.toString(16).padStart(2, '0')).join('')}`
}

export type BarCells = {
  filled: string[]
  head: boolean
  rest: string
}

// One line of `━`, resolved to half a cell: `╸` ends the fill on a half, `╺`
// starts what remains on a whole.
export const barCells = (
  fraction: number,
  columns: number,
  look: Gradient,
): BarCells => {
  const share = Math.min(1, Math.max(0, fraction))
  const halves = Math.round(share * columns * 2)
  const whole = Math.floor(halves / 2)
  const head = halves % 2 === 1
  const left = columns - whole - (head ? 1 : 0)
  const filled = Array.from({ length: whole }, (_, at) =>
    mix(look, columns > 1 ? at / (columns - 1) : 1),
  )

  return {
    filled,
    head,
    rest: left <= 0 ? '' : (head ? '━' : '╺') + '━'.repeat(left - 1),
  }
}

export const headColor = (look: Gradient, cells: BarCells, columns: number) =>
  mix(look, columns > 1 ? cells.filled.length / (columns - 1) : 1)

export const compactTokens = (tokens: number) => {
  if (tokens >= 1_000_000) {
    return `${Number((tokens / 1_000_000).toFixed(1))}M`
  }

  return tokens >= 1000 ? `${Math.round(tokens / 1000)}k` : `${tokens}`
}
