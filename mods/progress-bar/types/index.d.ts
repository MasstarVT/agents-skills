export type StepStatus = 'pending' | 'in_progress' | 'completed'
export type Step = { id?: string; title: string; status: StepStatus }
export type ContextFill = { percent: number; tokens: number; window: number }

declare module 'claude-code' {
  interface PluginState {
    'progress-bar': { plan: Step[]; context: ContextFill | null }
  }
}
