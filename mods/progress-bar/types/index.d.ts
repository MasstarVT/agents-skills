export type StepStatus = 'pending' | 'in_progress' | 'completed'
export type Step = { id?: string; title: string; status: StepStatus }
export type ContextFill = { percent: number; tokens: number; window: number }

export type AgentRunStatus = 'running' | 'idle' | 'done' | 'failed' | 'stopped'
export type AgentRun = {
  id: string
  label: string
  type: string
  status: AgentRunStatus
  isTeammate: boolean
  isListed: boolean
  tool: string | null
  tools: number
  steps: Step[]
  seconds: number | null
}

declare module 'claude-code' {
  interface PluginState {
    'progress-bar': {
      plan: Step[]
      context: ContextFill | null
      agents: Shaped<AgentRun[]>
      isThread: boolean
    }
  }
}
