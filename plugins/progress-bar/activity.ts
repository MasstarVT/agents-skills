export type ToolState = { status?: string }
export type Part = { type?: string; name?: string; state?: ToolState }
export type Message = { id?: string; type: string; time?: { created?: number; completed?: number }; agent?: string; content?: Part[] }
export type TurnStats = { steps: number; toolsDone: number; toolsRunning: string[]; agent?: string; capped: boolean }

const RUNNING = new Set(["streaming", "running"])
const DONE = new Set(["completed", "error"])

export function summarize(messages: Message[]): TurnStats {
  const sorted = [...messages].sort((a, b) => (a.time?.created ?? 0) - (b.time?.created ?? 0))
  let start = 0
  let sawUser = false
  sorted.forEach((message, index) => {
    if (message.type === "user") {
      start = index + 1
      sawUser = true
    }
  })
  const turn = sorted.slice(start).filter((message) => message.type === "assistant")
  if (turn.length === 0) return { steps: 0, toolsDone: 0, toolsRunning: [], capped: false }

  let toolsDone = 0
  let agent: string | undefined
  const toolsRunning: string[] = []
  for (const message of turn) {
    if (message.agent) agent = message.agent
    for (const part of message.content ?? []) {
      if (part.type !== "tool") continue
      const status = part.state?.status
      if (status !== undefined && DONE.has(status)) toolsDone += 1
      else if (status !== undefined && RUNNING.has(status)) toolsRunning.push(part.name ?? "tool")
    }
  }
  return { steps: turn.length, toolsDone, toolsRunning, agent, capped: !sawUser }
}

export function barFill(stats: TurnStats | null): { value: number; max: number } | null {
  if (stats === null || stats.steps === 0) return null
  return { value: stats.steps, max: stats.steps + 1 }
}
