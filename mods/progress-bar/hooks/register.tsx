import { atom, read, update } from 'claude-code'
import type { Color, EngineInterface, Register } from 'claude-code'

import type { AgentRun, AgentRunStatus, ContextFill, Step } from '../types'
import {
  addAgent,
  agentMeta,
  clearFinished,
  endTurn,
  hasActiveAgents,
  noteTool,
  patchAgent,
  settleAgents,
  summarizeAgents,
  visibleAgents,
  wakeAgent,
} from './agents'
import {
  BAR_HEIGHT,
  barCells,
  barSvg,
  compactTokens,
  contextLook,
  DONE_LOOK,
  FULL_LOOK,
  headColor,
  TASK_LOOK,
} from './bar'
import type { Gradient } from './bar'
import { progressLine, withLine } from './line'
import { applyPlanCall, applyTaskUpdate, finishAll, summarize } from './plan'
import type { PlanCall, TaskUpdateCall } from './plan'

const POLL_MS = 2000
const SIDE_BY_SIDE_COLUMNS = 70
const COLUMN_GAP = 3
const MOST_AGENT_ROWS = 4
const AGENT_BAR_SHARE = 0.24

// How a Claude Project's thread posts to the project chat. The Projects page
// draws no mod UI, so there the progress rides on these messages as text.
// Matched by its ending: the server's name differs between a thread that runs
// on this computer and one that runs in the cloud.
const THREAD_POST = /(^|__)send_message$/
const SHARED_CHANNEL = 'posted_to_shared_channel'
const THREAD_RELAY = 'projects-relay'

type ThreadPost = { message?: unknown; visibility?: unknown }

const AGENT_MARKS: Record<AgentRunStatus, { glyph: string; color: Color }> = {
  running: { glyph: '●', color: 'claude' },
  idle: { glyph: '○', color: 'subtle' },
  done: { glyph: '✓', color: 'success' },
  failed: { glyph: '✕', color: 'error' },
  stopped: { glyph: '■', color: 'warning' },
}

const plan = atom({ plugin: 'progress-bar', key: 'plan' } as const, [])
const context = atom({ plugin: 'progress-bar', key: 'context' } as const, null)
// Change the tag when an agent row's fields change: it declines what an earlier
// version stored, which outlives a reload.
const agents = atom({ plugin: 'progress-bar', key: 'agents' } as const, [], {
  shape: 'agents-1',
})

const isThread = atom(
  { plugin: 'progress-bar', key: 'isThread' } as const,
  false,
)

const refreshContext = async ($: EngineInterface) => {
  const { context: live } = await $.session.usage()
  const fill: ContextFill | null =
    live.percent === undefined || live.tokens === undefined
      ? null
      : { percent: live.percent, tokens: live.tokens, window: live.window }
  const shown = await read($, context)

  if (shown?.tokens !== fill?.tokens || shown?.window !== fill?.window) {
    await update($, context, () => fill)
  }
}

const refreshAgents = async ($: EngineInterface) => {
  const runs = await read($, agents)
  if (!hasActiveAgents(runs)) return

  const listed = await $.agent.list()
  const settled = settleAgents(runs, listed)

  if (JSON.stringify(settled) !== JSON.stringify(runs)) {
    await update($, agents, current => settleAgents(current, listed))
  }
}

const refreshAll = ($: EngineInterface) =>
  Promise.allSettled([refreshContext($), refreshAgents($)])

const changeSteps = async (
  $: EngineInterface,
  agentId: string | undefined,
  change: (steps: Step[]) => Step[],
) => {
  if (agentId === undefined) {
    await update($, plan, change)
  } else {
    await update($, agents, runs =>
      patchAgent(runs, agentId, run => ({ ...run, steps: change(run.steps) })),
    )
  }
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    const started = await next(e)
    await refreshAll($)
    $.clock.every(POLL_MS, () => void refreshAll($))

    return started
  })

  on('session.end', async ($, e, next) => {
    await update($, plan, () => [])
    await update($, agents, () => [])

    return next(e)
  })

  on('turn.start', async ($, e, next) => {
    const { agentId } = e
    if (agentId === undefined) {
      await update($, plan, () => [])
      await update($, agents, clearFinished)
    } else {
      await update($, agents, runs => wakeAgent(runs, agentId))
    }

    return next(e)
  })

  on('turn.complete', async ($, e, next) => {
    const { agentId } = e
    if (agentId !== undefined) {
      await update($, agents, runs => endTurn(runs, agentId, e))

      return next(e)
    }

    await refreshAll($)
    const ended = await next(e)
    if (e.reason !== 'answer' || !(await read($, isThread))) return ended

    const line = progressLine(await read($, plan), await read($, context))

    return line === null ? ended : { ...ended, text: line }
  })

  on('prompt.submit', async ($, e, next) => {
    if (e.origin.kind === THREAD_RELAY) await update($, isThread, () => true)

    return next(e)
  }).catch(($, e, next) => next(e))

  on('tool.call', { tool: THREAD_POST }, async ($, e, next) => {
    const post = e as unknown as ThreadPost
    const { message } = post
    const isShared = post.visibility === SHARED_CHANNEL

    if (e.agentId !== undefined || !isShared || typeof message !== 'string') {
      return next(e)
    }

    await update($, isThread, () => true)
    await refreshContext($).catch(() => {})
    const line = progressLine(await read($, plan), await read($, context))

    return line === null
      ? next(e)
      : next({ ...e, message: withLine(message, line) })
  }).catch(($, e, next) => next(e))

  on('agent.spawn', async ($, e, next) => {
    const started = await next(e)
    const id = started.agentId
    if (id !== undefined) {
      const spawned = {
        id,
        label: e.description || e.subagentType,
        type: e.subagentType,
        isTeammate: e.isTeammate === true,
      }
      await update($, agents, runs => addAgent(runs, spawned))
    }

    return started
  }).catch(($, e, next) => next(e))

  on('tool.call', async ($, e, next) => {
    const { agentId } = e
    if (agentId !== undefined) {
      await update($, agents, runs => noteTool(runs, agentId, e.tool))
    }

    return next(e)
  }).catch(($, e, next) => next(e))

  on('tool.call', { tool: 'mcp__ccd_turn__update_plan' }, async ($, e, next) => {
    const ran = await next(e)
    const call = e as unknown as PlanCall
    await changeSteps($, e.agentId, steps => applyPlanCall(steps, call))

    return ran
  }).catch(($, e, next) => next(e))

  on('tool.call', { tool: 'mcp__ccd_turn__wrap_up' }, async ($, e, next) => {
    const ran = await next(e)
    await changeSteps($, e.agentId, finishAll)

    return ran
  }).catch(($, e, next) => next(e))

  on('tool.call', { tool: 'TodoWrite' }, async ($, e, next) => {
    const ran = await next(e)
    const written = e.todos.map(todo => ({
      title: todo.content,
      status: todo.status,
    }))
    await changeSteps($, e.agentId, () => written)

    return ran
  }).catch(($, e, next) => next(e))

  on('tool.call', { tool: 'TaskCreate' }, async ($, e, next) => {
    const ran = await next(e)
    if (ran.deny === undefined && !ran.isError) {
      const { task } = ran.result
      const step = {
        id: task.id,
        title: task.subject,
        status: 'pending',
      } as const
      await changeSteps($, e.agentId, steps => [...steps, step])
    }

    return ran
  }).catch(($, e, next) => next(e))

  on('tool.call', { tool: 'TaskUpdate' }, async ($, e, next) => {
    const ran = await next(e)
    const call = e as unknown as TaskUpdateCall
    await changeSteps($, e.agentId, steps => applyTaskUpdate(steps, call))

    return ran
  }).catch(($, e, next) => next(e))

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    const steps = await read($, plan)
    const fill = await read($, context)
    const runs = await read($, agents)
    const isEmpty = steps.length === 0 && fill === null && runs.length === 0

    if (e.props.hasSurvey || isEmpty) {
      return next(e)
    }

    const { Box, Text } = $.ui.resolve(e)
    const columns = e.props.bodyColumns
    const hasBoth = steps.length > 0 && fill !== null
    const isSideBySide = hasBoth && columns >= SIDE_BY_SIDE_COLUMNS
    const taskColumns = isSideBySide ? Math.floor(columns * 0.64) : columns
    const contextColumns = isSideBySide
      ? columns - taskColumns - COLUMN_GAP
      : columns

    type Bar = {
      id: string
      fraction: number
      look: Gradient
      alt: string
      columns: number
      svgWidth: number
      isLive: boolean
    }

    const drawBar = (bar: Bar) => {
      if (e.surface === 'desktop') {
        const { Svg } = $.ui.resolve(e)

        return (
          <Svg
            source={barSvg({
              id: bar.id,
              fraction: bar.fraction,
              look: bar.look,
              width: bar.svgWidth,
              isLive: bar.isLive,
            })}
            alt={bar.alt}
            height={BAR_HEIGHT}
          />
        )
      }

      const cells = barCells(bar.fraction, bar.columns, bar.look)

      return (
        <Text wrap="truncate-end">
          {cells.filled.map(color => (
            <Text color={color}>━</Text>
          ))}
          {cells.head && (
            <Text color={headColor(bar.look, cells, bar.columns)}>╸</Text>
          )}
          <Text color="subtle">{cells.rest}</Text>
        </Text>
      )
    }

    const drawAgent = (run: AgentRun, at: number) => {
      const mark = AGENT_MARKS[run.status]
      const progress = run.steps.length > 0 ? summarize(run.steps) : null
      const failedLook = run.status === 'failed' ? FULL_LOOK : TASK_LOOK

      return (
        <Box columnGap={1} alignItems="center" width="100%">
          <Text size="footnote" color={mark.color}>
            {mark.glyph}
          </Text>
          <Box flexGrow={1} flexShrink={1} minWidth={0}>
            <Text size="footnote" wrap="truncate-end">
              {run.label} <Text dimColor>{run.type}</Text>
            </Text>
          </Box>
          {progress && (
            <Box key={`agent-bar-${run.id}`} width="24%" flexShrink={0}>
              {drawBar({
                id: `progress-bar-agent-${at}`,
                fraction: progress.fraction,
                look: progress.isDone ? DONE_LOOK : failedLook,
                alt: `${run.label}, ${agentMeta(run)}`,
                columns: Math.floor(columns * AGENT_BAR_SHARE),
                svgWidth: 700,
                isLive: e.props.isWorking && run.status === 'running',
              })}
            </Box>
          )}
          <Text size="footnote" dimColor tabular wrap="truncate-end">
            {agentMeta(run)}
          </Text>
        </Box>
      )
    }

    const progress = steps.length > 0 ? summarize(steps) : null
    const percent = progress ? Math.round(progress.fraction * 100) : 0
    const isTaskLive = e.props.isWorking && progress?.isDone === false

    const crew = runs.length > 0 ? summarizeAgents(runs) : null
    const crewPercent = crew ? Math.round(crew.fraction * 100) : 0
    const laneRows = isSideBySide
      ? 2
      : (progress ? 2 : 0) + (fill ? 2 : 0)
    const room = Math.min(
      MOST_AGENT_ROWS,
      Math.max(1, e.props.maxRows - laneRows - 3),
    )
    const shownRuns = visibleAgents(runs, room)
    const crewLook = () => {
      if (crew?.hasFailed) return FULL_LOOK

      return crew?.isDone ? DONE_LOOK : TASK_LOOK
    }

    return (
      <Box flexDirection="column" rowGap="sm" width="100%">
        {(progress || fill) && (
          <Box
            flexDirection={isSideBySide ? 'row' : 'column'}
            justifyContent="space-between"
            rowGap="sm"
            width="100%"
          >
            {progress && (
              <Box
                flexDirection="column"
                rowGap="xs"
                width={isSideBySide ? '64%' : '100%'}
              >
                <Box justifyContent="space-between" columnGap={1}>
                  <Text size="footnote" wrap="truncate-end">
                    <Text weight="semibold">{progress.heading}</Text>
                    {progress.detail && (
                      <Text dimColor>{`  ${progress.detail}`}</Text>
                    )}
                  </Text>
                  <Text
                    size="footnote"
                    weight="semibold"
                    tabular
                    color={progress.isDone ? 'success' : 'claude'}
                  >
                    {percent}%
                  </Text>
                </Box>
                {drawBar({
                  id: 'progress-bar-task',
                  fraction: progress.fraction,
                  look: progress.isDone ? DONE_LOOK : TASK_LOOK,
                  alt: `${progress.heading}, ${percent}% done`,
                  columns: taskColumns,
                  svgWidth: isSideBySide ? 1200 : 1600,
                  isLive: isTaskLive,
                })}
              </Box>
            )}
            {fill && (
              <Box
                flexDirection="column"
                rowGap="xs"
                width={isSideBySide ? '32%' : '100%'}
              >
                <Box justifyContent="space-between" columnGap={1}>
                  <Text size="footnote" dimColor>
                    Context
                  </Text>
                  <Text size="footnote" dimColor tabular>
                    {`${fill.percent}% · ${compactTokens(fill.tokens)} / ${compactTokens(fill.window)}`}
                  </Text>
                </Box>
                {drawBar({
                  id: 'progress-bar-context',
                  fraction: fill.percent / 100,
                  look: contextLook(fill.percent),
                  alt: `Context window ${fill.percent}% full`,
                  columns: contextColumns,
                  svgWidth: isSideBySide ? 600 : 1600,
                  isLive: e.props.isWorking && !progress && !crew,
                })}
              </Box>
            )}
          </Box>
        )}
        {crew && (
          <Box flexDirection="column" rowGap="xs" width="100%">
            <Box justifyContent="space-between" columnGap={1}>
              <Text size="footnote" wrap="truncate-end">
                <Text weight="semibold">Agents</Text>
                <Text dimColor>{`  ${crew.detail}`}</Text>
              </Text>
              <Text
                size="footnote"
                weight="semibold"
                tabular
                color={crew.isDone && !crew.hasFailed ? 'success' : 'claude'}
              >
                {crewPercent}%
              </Text>
            </Box>
            {drawBar({
              id: 'progress-bar-agents',
              fraction: crew.fraction,
              look: crewLook(),
              alt: `Agents, ${crew.detail}`,
              columns,
              svgWidth: 1600,
              isLive: e.props.isWorking && crew.isRunning,
            })}
            {shownRuns.map(drawAgent)}
            {runs.length > shownRuns.length && (
              <Text size="footnote" dimColor>
                +{runs.length - shownRuns.length} more
              </Text>
            )}
          </Box>
        )}
      </Box>
    )
  })
}
