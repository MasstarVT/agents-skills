import type { AgentInfo, AgentStatus } from 'claude-code'

import type { AgentRun, AgentRunStatus } from '../types'

type Spawned = Pick<AgentRun, 'id' | 'label' | 'type' | 'isTeammate'>

type TurnEnding = { durationMs: number; isAborted: boolean; reason: string }

const isActive = (run: AgentRun) =>
  run.status === 'running' || run.status === 'idle'

export const hasActiveAgents = (runs: AgentRun[]) => runs.some(isActive)

export const patchAgent = (
  runs: AgentRun[],
  id: string,
  change: (run: AgentRun) => AgentRun,
): AgentRun[] =>
  runs.some(run => run.id === id)
    ? runs.map(run => (run.id === id ? change(run) : run))
    : runs

export const wakeAgent = (runs: AgentRun[], id: string) =>
  patchAgent(runs, id, run => ({ ...run, status: 'running', seconds: null }))

export const addAgent = (runs: AgentRun[], spawned: Spawned): AgentRun[] =>
  runs.some(run => run.id === spawned.id)
    ? wakeAgent(runs, spawned.id)
    : [
        ...runs,
        {
          ...spawned,
          status: 'running',
          isListed: false,
          tool: null,
          tools: 0,
          steps: [],
          seconds: null,
        },
      ]

export const noteTool = (runs: AgentRun[], id: string, tool: string) =>
  patchAgent(runs, id, run => ({
    ...run,
    status: 'running',
    tool: tool.split('__').pop() ?? tool,
    tools: run.tools + 1,
  }))

const endingStatus = (ending: TurnEnding): AgentRunStatus => {
  if (ending.isAborted) return 'stopped'

  return ending.reason === 'answer' ? 'done' : 'failed'
}

// A teammate's turn ending only means it waits for its next message.
export const endTurn = (runs: AgentRun[], id: string, ending: TurnEnding) =>
  patchAgent(runs, id, run => ({
    ...run,
    status: run.isTeammate ? 'idle' : endingStatus(ending),
    tool: null,
    seconds: run.isTeammate ? null : Math.round(ending.durationMs / 1000),
  }))

const LISTED_STATUS: Partial<Record<AgentStatus, AgentRunStatus>> = {
  completed: 'done',
  failed: 'failed',
  killed: 'stopped',
  idle: 'idle',
}

// Foreground and workflow agents may never be listed, so only an agent the list
// has shown can be taken as ended by leaving it.
export const settleAgents = (runs: AgentRun[], listed: AgentInfo[]) =>
  runs.map((run): AgentRun => {
    if (!isActive(run)) return run

    const info = listed.find(agent => agent.id === run.id)
    if (!info) {
      return run.isListed ? { ...run, status: 'done', tool: null } : run
    }

    const status = LISTED_STATUS[info.status] ?? run.status

    return { ...run, status, isListed: true }
  })

// Agents of one batch stay together, so a total never shrinks while some run.
export const clearFinished = (runs: AgentRun[]) =>
  runs.some(run => run.status === 'running')
    ? runs
    : runs.filter(run => run.status === 'idle')

export const summarizeAgents = (runs: AgentRun[]) => {
  const finished = runs.filter(run => !isActive(run)).length
  const failed = runs.filter(run => run.status === 'failed').length
  const counted = `${finished} of ${runs.length} finished`

  return {
    detail: failed > 0 ? `${counted} · ${failed} failed` : counted,
    fraction: finished / runs.length,
    hasFailed: failed > 0,
    isDone: finished === runs.length,
    isRunning: runs.some(run => run.status === 'running'),
  }
}

export const visibleAgents = (runs: AgentRun[], room: number) =>
  runs.length <= room
    ? runs
    : [
        ...runs.filter(isActive),
        ...runs.filter(run => !isActive(run)),
      ].slice(0, room)

const duration = (seconds: number) =>
  seconds < 60
    ? `${seconds}s`
    : `${Math.floor(seconds / 60)}m ${seconds % 60}s`

const stateOf = (run: AgentRun) => {
  if (run.status === 'running') return run.tool
  if (run.status === 'done' && run.seconds !== null) {
    return `done in ${duration(run.seconds)}`
  }

  return run.status
}

export const agentMeta = (run: AgentRun) => {
  const done = run.steps.filter(step => step.status === 'completed').length
  const steps =
    run.steps.length > 0 ? `${done} of ${run.steps.length} steps` : null
  const tools = run.tools === 1 ? '1 tool' : `${run.tools} tools`

  return [stateOf(run), steps, tools].filter(Boolean).join(' · ')
}
