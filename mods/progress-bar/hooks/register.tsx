import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { ContextFill } from '../types'
import {
  BAR_HEIGHT,
  barCells,
  barSvg,
  compactTokens,
  contextLook,
  DONE_LOOK,
  headColor,
  TASK_LOOK,
} from './bar'
import type { Gradient } from './bar'
import { applyPlanCall, applyTaskUpdate, finishAll, summarize } from './plan'
import type { PlanCall, TaskUpdateCall } from './plan'

const POLL_MS = 2000
const SIDE_BY_SIDE_COLUMNS = 70
const COLUMN_GAP = 3

const plan = atom({ plugin: 'progress-bar', key: 'plan' } as const, [])
const context = atom({ plugin: 'progress-bar', key: 'context' } as const, null)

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

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    const started = await next(e)
    await refreshContext($)
    $.clock.every(POLL_MS, () => void refreshContext($).catch(() => {}))

    return started
  })

  on('session.end', async ($, e, next) => {
    await update($, plan, () => [])

    return next(e)
  })

  on('turn.start', async ($, e, next) => {
    if (e.agentId === undefined) await update($, plan, () => [])

    return next(e)
  })

  on('turn.complete', async ($, e, next) => {
    await refreshContext($)

    return next(e)
  })

  on('tool.call', { tool: 'mcp__ccd_turn__update_plan' }, async ($, e, next) => {
    const ran = await next(e)
    if (e.agentId === undefined) {
      const call = e as unknown as PlanCall
      await update($, plan, steps => applyPlanCall(steps, call))
    }

    return ran
  })

  on('tool.call', { tool: 'mcp__ccd_turn__wrap_up' }, async ($, e, next) => {
    const ran = await next(e)
    if (e.agentId === undefined) await update($, plan, finishAll)

    return ran
  })

  on('tool.call', { tool: 'TodoWrite' }, async ($, e, next) => {
    const ran = await next(e)
    if (e.agentId === undefined) {
      const steps = e.todos.map(todo => ({
        title: todo.content,
        status: todo.status,
      }))
      await update($, plan, () => steps)
    }

    return ran
  })

  on('tool.call', { tool: 'TaskCreate' }, async ($, e, next) => {
    const ran = await next(e)
    if (e.agentId === undefined && ran.deny === undefined && !ran.isError) {
      const { task } = ran.result
      const step = {
        id: task.id,
        title: task.subject,
        status: 'pending',
      } as const
      await update($, plan, steps => [...steps, step])
    }

    return ran
  })

  on('tool.call', { tool: 'TaskUpdate' }, async ($, e, next) => {
    const ran = await next(e)
    if (e.agentId === undefined) {
      const call = e as unknown as TaskUpdateCall
      await update($, plan, steps => applyTaskUpdate(steps, call))
    }

    return ran
  })

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    const steps = await read($, plan)
    const fill = await read($, context)

    if (e.props.hasSurvey || (steps.length === 0 && fill === null)) {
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

    type Lane = {
      id: string
      fraction: number
      look: Gradient
      alt: string
      columns: number
      svgWidth: number
      isLive: boolean
    }

    const drawBar = (lane: Lane) => {
      if (e.surface === 'desktop') {
        const { Svg } = $.ui.resolve(e)

        return (
          <Svg
            source={barSvg({
              id: lane.id,
              fraction: lane.fraction,
              look: lane.look,
              width: lane.svgWidth,
              isLive: lane.isLive,
            })}
            alt={lane.alt}
            height={BAR_HEIGHT}
          />
        )
      }

      const cells = barCells(lane.fraction, lane.columns, lane.look)

      return (
        <Text wrap="truncate-end">
          {cells.filled.map(color => (
            <Text color={color}>━</Text>
          ))}
          {cells.head && (
            <Text color={headColor(lane.look, cells, lane.columns)}>╸</Text>
          )}
          <Text color="subtle">{cells.rest}</Text>
        </Text>
      )
    }

    const progress = steps.length > 0 ? summarize(steps) : null
    const percent = progress ? Math.round(progress.fraction * 100) : 0
    const isTaskLive = e.props.isWorking && progress?.isDone === false

    return (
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
                {progress.detail && <Text dimColor>{`  ${progress.detail}`}</Text>}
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
              isLive: e.props.isWorking && !progress,
            })}
          </Box>
        )}
      </Box>
    )
  })
}
