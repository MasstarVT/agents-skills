import type { Step, StepStatus } from '../types'

export type PlanCall = {
  items?: { content: string; status: StepStatus }[]
  advance?: boolean
  done?: number[]
  start?: number
}

export type TaskUpdateCall = {
  taskId: string
  subject?: string
  status?: StepStatus | 'deleted'
}

const start = (steps: Step[], index: number): Step[] =>
  steps.map((step, at) => {
    if (at === index) return { ...step, status: 'in_progress' }

    return step.status === 'in_progress'
      ? { ...step, status: 'pending' }
      : step
  })

const finish = (steps: Step[], index: number): Step[] =>
  steps.map((step, at) =>
    at === index ? { ...step, status: 'completed' } : step,
  )

const advance = (steps: Step[]): Step[] => {
  const current = steps.findIndex(step => step.status === 'in_progress')
  const finished = current === -1 ? steps : finish(steps, current)
  const following = finished.findIndex(step => step.status === 'pending')

  return following === -1 ? finished : start(finished, following)
}

export const applyPlanCall = (steps: Step[], call: PlanCall): Step[] => {
  if (call.items) {
    return call.items.map(item => ({
      title: item.content,
      status: item.status,
    }))
  }

  let next = call.advance ? advance(steps) : steps
  for (const number of call.done ?? []) next = finish(next, number - 1)

  return call.start === undefined ? next : start(next, call.start - 1)
}

export const finishAll = (steps: Step[]): Step[] =>
  steps.map(step => ({ ...step, status: 'completed' }))

export const applyTaskUpdate = (steps: Step[], call: TaskUpdateCall): Step[] => {
  if (call.status === 'deleted') {
    return steps.filter(step => step.id !== call.taskId)
  }

  const { status, subject } = call

  return steps.map(step =>
    step.id === call.taskId
      ? {
          ...step,
          title: subject ?? step.title,
          status: status ?? step.status,
        }
      : step,
  )
}

export type Progress = {
  heading: string
  detail: string
  fraction: number
  isDone: boolean
}

export const summarize = (steps: Step[]): Progress => {
  const total = steps.length
  const done = steps.filter(step => step.status === 'completed').length
  const current =
    steps.find(step => step.status === 'in_progress') ??
    steps.find(step => step.status === 'pending')

  if (!current) {
    return {
      heading: total === 1 ? 'Step done' : `All ${total} steps done`,
      detail: '',
      fraction: 1,
      isDone: true,
    }
  }

  return {
    heading: `Step ${steps.indexOf(current) + 1} of ${total}`,
    detail: current.title,
    fraction: done / total,
    isDone: false,
  }
}
