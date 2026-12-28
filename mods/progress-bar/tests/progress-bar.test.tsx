import { expect, test } from 'claude-code/testing'
import type { On } from 'claude-code'

import { addAgent, endTurn, summarizeAgents, wakeAgent } from '../hooks/agents'

const BAND = {
  plugin: 'progress-bar',
  component: 'AbovePrompt',
  props: {
    hasSurvey: false,
    isCollapsed: false,
    isWorking: true,
    maxRows: 10,
    bodyColumns: 80,
    scroll: { offset: 0, bodyRows: 10 },
    view: {},
  },
} as const

const USAGE = {
  value: {
    startedAt: 0,
    context: { tokens: 68_000, window: 200_000, percent: 34 },
    rateLimits: [],
  },
}

const PLAN = 'mcp__ccd_turn__update_plan'

test('a plan shows its step, its percent and a bar on both surfaces', async ($, on) => {
  on('session.usage', () => USAGE)
  on('tool.call', () => ({ result: {} }))
  on('turn.complete', () => ({ text: '' }))
  await $.tool.call({
    tool: PLAN,
    items: [
      { content: 'Read the code', status: 'in_progress' },
      { content: 'Write the fix', status: 'pending' },
      { content: 'Run the tests', status: 'pending' },
      { content: 'Open the PR', status: 'pending' },
    ],
  })
  await $.tool.call({ tool: PLAN, advance: true })

  for (const surface of ['terminal', 'desktop'] as const) {
    const ui = await $.ui.mount({ ...BAND, surface })

    expect(await ui.find({ type: 'Text', text: /Step 2 of 4/ })).toBeDefined()
    expect(await ui.find({ type: 'Text', text: /Write the fix/ })).toBeDefined()
    expect(await ui.find({ type: 'Text', text: /25%/ })).toBeDefined()

    if (surface === 'desktop') {
      expect(await ui.find({ type: 'Svg' })).toBeDefined()
    } else {
      expect(await ui.find({ type: 'Text', text: /━/ })).toBeDefined()
    }
    await ui.unmount()
  }
})

test('every plan form is mirrored, and wrapping up finishes it', async ($, on) => {
  on('tool.call', () => ({ result: {} }))
  await $.tool.call({
    tool: PLAN,
    items: [
      { content: 'One', status: 'in_progress' },
      { content: 'Two', status: 'pending' },
      { content: 'Three', status: 'pending' },
    ],
  })
  await $.tool.call({ tool: PLAN, done: [1], start: 3 })

  const midway = await $.ui.mount({ ...BAND, surface: 'terminal' })
  expect(await midway.find({ type: 'Text', text: /Step 3 of 3/ })).toBeDefined()
  expect(await midway.find({ type: 'Text', text: /33%/ })).toBeDefined()
  await midway.unmount()

  await $.tool.call({ tool: 'mcp__ccd_turn__wrap_up', recap: 'Done.' })

  const finished = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect(
    await finished.find({ type: 'Text', text: /All 3 steps done/ }),
  ).toBeDefined()
  expect(await finished.find({ type: 'Text', text: /100%/ })).toBeDefined()
  await finished.unmount()
})

test('the task tools build and move a plan', async ($, on) => {
  on('tool.call', { tool: 'TaskCreate' }, (_, e) => ({
    result: { task: { id: e.subject, subject: e.subject } },
  }))
  on('tool.call', { tool: 'TaskUpdate' }, () => ({ result: {} }))
  await $.tool.call({ tool: 'TaskCreate', subject: 'One', description: '' })
  await $.tool.call({ tool: 'TaskCreate', subject: 'Two', description: '' })
  await $.tool.call({ tool: 'TaskUpdate', taskId: 'One', status: 'completed' })
  await $.tool.call({ tool: 'TaskUpdate', taskId: 'Two', status: 'in_progress' })

  const ui = await $.ui.mount({ ...BAND, surface: 'terminal' })
  expect(await ui.find({ type: 'Text', text: /Step 2 of 2/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /50%/ })).toBeDefined()
  await ui.unmount()
})

test('a subagent cannot overwrite the plan', async ($, on) => {
  on('tool.call', () => ({ result: {} }))
  await $.tool.call({
    tool: PLAN,
    items: [{ content: 'Mine', status: 'in_progress' }],
  })
  await $.tool.call({
    tool: 'TodoWrite',
    agentId: 'helper',
    todos: [{ content: 'Theirs', status: 'pending', activeForm: 'Theirs' }],
  })

  const ui = await $.ui.mount({ ...BAND, surface: 'terminal' })
  expect(await ui.find({ type: 'Text', text: /Mine/ })).toBeDefined()
  await ui.unmount()
})

test('a new turn starts with no plan on show', async ($, on) => {
  on('tool.call', () => ({ result: {} }))
  on('turn.start', (_, e) => ({ turnId: e.turnId }))
  on('ui.render', ($, e) => {
    const { Text } = $.ui.resolve(e)

    return <Text>engine</Text>
  })
  await $.tool.call({
    tool: PLAN,
    items: [{ content: 'Old', status: 'completed' }],
  })
  await $.turn.start({ text: 'next', turnId: 't1' })

  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect(await ui.find({ type: 'Text', text: /engine/ })).toBeDefined()
  await ui.unmount()
})

test('the context lane shows alone until a plan exists', async ($, on) => {
  on('session.usage', () => USAGE)
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })

  for (const surface of ['terminal', 'desktop'] as const) {
    const ui = await $.ui.mount({ ...BAND, surface })

    expect(await ui.find({ type: 'Text', text: /Context/ })).toBeDefined()
    expect(
      await ui.find({ type: 'Text', text: /34% · 68k \/ 200k/ }),
    ).toBeDefined()
    await ui.unmount()
  }
})

const spawnsByDescription = (on: On) => {
  on('agent.spawn', (_, e) => ({ model: 'test', agentId: e.description }))
  on('tool.call', () => ({ result: {} }))
}

const ENGINE_BAND = (on: On) => {
  on('ui.render', ($, e) => {
    const { Text } = $.ui.resolve(e)

    return <Text>engine</Text>
  })
}

const SPAWN = {
  tool_use_id: 'spawn',
  prompt: 'Go.',
  subagentType: 'Explore',
  provider: { plugin: 'engine', tier: 'core' },
  parentModel: 'test',
  background: false,
  fork: false,
} as const

const ended = (agentId: string, reason: 'answer' | 'error' = 'answer') => ({
  answer: '',
  durationMs: 42_000,
  isAborted: false,
  turnId: `turn-${agentId}`,
  agentId,
  reason,
})

test('each agent shows its work and the lane counts them', async ($, on) => {
  spawnsByDescription(on)
  await $.agent.spawn({ ...SPAWN, description: 'Find the auth code' })
  await $.agent.spawn({ ...SPAWN, description: 'Read the docs' })
  await $.tool.call({ tool: 'Bash', command: 'ls', agentId: 'Find the auth code' })
  await $.tool.call({ tool: 'Bash', command: 'pwd', agentId: 'Find the auth code' })

  for (const surface of ['terminal', 'desktop'] as const) {
    const ui = await $.ui.mount({ ...BAND, surface })

    expect(await ui.find({ type: 'Text', text: /0 of 2 finished/ })).toBeDefined()
    expect(await ui.find({ type: 'Text', text: /Find the auth code/ })).toBeDefined()
    expect(await ui.find({ type: 'Text', text: /Bash · 2 tools/ })).toBeDefined()
    expect(await ui.find({ type: 'Text', text: /0 tools/ })).toBeDefined()
    await ui.unmount()
  }
})

test('a foreground agent is followed from inside its Agent call', async ($, on) => {
  on('agent.spawn', (_, e) => ({ model: 'test', agentId: e.description }))
  on('tool.call', { tool: 'Bash' }, () => ({ result: {} }))
  on('tool.call', { tool: 'Agent' }, async () => {
    await $.agent.spawn({ ...SPAWN, description: 'Nested' })
    await $.tool.call({ tool: 'Bash', command: 'ls', agentId: 'Nested' })

    const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
    expect(await ui.find({ type: 'Text', text: /Bash · 1 tool/ })).toBeDefined()
    await ui.unmount()

    return { result: {} }
  })

  await $.tool.call({
    tool: 'Agent',
    description: 'Nested',
    prompt: 'Go.',
    subagent_type: 'Explore',
  })
})

test('an agent with a task list gets a bar of its own', async ($, on) => {
  spawnsByDescription(on)
  await $.agent.spawn({ ...SPAWN, description: 'Planner' })
  await $.tool.call({
    tool: 'TodoWrite',
    agentId: 'Planner',
    todos: [
      { content: 'One', status: 'completed', activeForm: 'One' },
      { content: 'Two', status: 'in_progress', activeForm: 'Two' },
    ],
  })

  for (const surface of ['terminal', 'desktop'] as const) {
    const ui = await $.ui.mount({ ...BAND, surface })

    expect(await ui.find({ type: 'Text', text: /1 of 2 steps/ })).toBeDefined()
    expect(await ui.find({ key: 'agent-bar-Planner' })).toBeDefined()
    await ui.unmount()
  }
})

test('an agent without a task list gets no made-up bar', async ($, on) => {
  spawnsByDescription(on)
  await $.agent.spawn({ ...SPAWN, description: 'Plain' })
  await $.tool.call({ tool: 'Bash', command: 'ls', agentId: 'Plain' })

  for (const surface of ['terminal', 'desktop'] as const) {
    const ui = await $.ui.mount({ ...BAND, surface })

    expect(await ui.find({ key: 'agent-bar-Plain' })).toBeUndefined()
    await ui.unmount()
  }
})

test('an ending turn finishes its agent, or fails it', async ($, on) => {
  spawnsByDescription(on)
  on('turn.complete', () => ({ text: '' }))
  await $.agent.spawn({ ...SPAWN, description: 'Good' })
  await $.agent.spawn({ ...SPAWN, description: 'Bad' })
  await $.agent.spawn({ ...SPAWN, description: 'Busy' })
  await $.turn.complete(ended('Good'))
  await $.turn.complete(ended('Bad', 'error'))

  for (const surface of ['terminal', 'desktop'] as const) {
    const ui = await $.ui.mount({ ...BAND, surface })

    expect(
      await ui.find({ type: 'Text', text: /2 of 3 finished · 1 failed/ }),
    ).toBeDefined()
    expect(await ui.find({ type: 'Text', text: /done in 42s/ })).toBeDefined()
    expect(await ui.find({ type: 'Text', text: /67%/ })).toBeDefined()
    await ui.unmount()
  }
})

test('a loop no agent spawned is ignored', async ($, on) => {
  ENGINE_BAND(on)
  on('tool.call', () => ({ result: {} }))
  await $.tool.call({ tool: 'Bash', command: 'ls', agentId: 'compaction' })

  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect(await ui.find({ type: 'Text', text: /Agents/ })).toBeUndefined()
  expect(await ui.find({ type: 'Text', text: /engine/ })).toBeDefined()
  await ui.unmount()
})

test('a refused spawn draws no agent', async ($, on) => {
  ENGINE_BAND(on)
  on('agent.spawn', () => ({ deny: 'no' }))
  await $.agent.spawn({ ...SPAWN, description: 'Refused' })

  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect(await ui.find({ type: 'Text', text: /Refused/ })).toBeUndefined()
  await ui.unmount()
})

test('a main turn keeps a running batch and drops a finished one', async ($, on) => {
  spawnsByDescription(on)
  ENGINE_BAND(on)
  on('turn.complete', () => ({ text: '' }))
  on('turn.start', (_, e) => ({ turnId: e.turnId }))
  await $.agent.spawn({ ...SPAWN, description: 'First' })
  await $.agent.spawn({ ...SPAWN, description: 'Second' })
  await $.turn.complete(ended('First'))
  await $.turn.start({ text: '', turnId: 'main-1' })

  const running = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect(await running.find({ type: 'Text', text: /1 of 2 finished/ })).toBeDefined()
  await running.unmount()

  await $.turn.complete(ended('Second'))
  await $.turn.start({ text: '', turnId: 'main-2' })

  const cleared = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect(await cleared.find({ type: 'Text', text: /Agents/ })).toBeUndefined()
  await cleared.unmount()
})

test('rows past the room collapse, running agents first', async ($, on) => {
  spawnsByDescription(on)
  on('turn.complete', () => ({ text: '' }))
  for (const description of ['A1', 'A2', 'A3', 'A4', 'A5', 'A6']) {
    await $.agent.spawn({ ...SPAWN, description })
  }
  await $.turn.complete(ended('A1'))

  const ui = await $.ui.mount({ ...BAND, surface: 'terminal' })
  expect(await ui.find({ type: 'Text', text: /\+2 more/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /A2/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /A1/ })).toBeUndefined()
  await ui.unmount()
})

test('the agent list settles statuses, but only for agents it has shown', async ($, on) => {
  spawnsByDescription(on)
  on('turn.complete', () => ({ text: '' }))
  const row = { description: '', type: 'Explore' }
  let listed = [
    { ...row, id: 'Stopped', status: 'killed' as const },
    { ...row, id: 'Leaves', status: 'running' as const },
  ]
  on('agent.list', () => ({ value: listed }))
  await $.agent.spawn({ ...SPAWN, description: 'Stopped' })
  await $.agent.spawn({ ...SPAWN, description: 'Leaves' })
  await $.agent.spawn({ ...SPAWN, description: 'Unlisted' })

  await $.turn.complete({ ...ended('main'), agentId: undefined })
  listed = []
  await $.turn.complete({ ...ended('main'), agentId: undefined })

  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect(await ui.find({ type: 'Text', text: /stopped · 0 tools/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /done · 0 tools/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /2 of 3 finished/ })).toBeDefined()
  await ui.unmount()
})

test('a teammate waits between turns rather than finishing', () => {
  const [teammate] = addAgent([], {
    id: 'scout',
    label: 'Scout',
    type: 'teammate',
    isTeammate: true,
  })
  const runs = endTurn(teammate ? [teammate] : [], 'scout', {
    durationMs: 1000,
    isAborted: false,
    reason: 'answer',
  })

  expect(runs[0]?.status).toBe('idle')
  expect(summarizeAgents(runs).isDone).toBe(false)
  expect(wakeAgent(runs, 'scout')[0]?.status).toBe('running')
})

test('a survey keeps the band', async ($, on) => {
  on('ui.render', ($, e) => {
    const { Text } = $.ui.resolve(e)

    return <Text>survey</Text>
  })
  on('tool.call', () => ({ result: {} }))
  await $.tool.call({
    tool: PLAN,
    items: [{ content: 'One', status: 'in_progress' }],
  })

  const ui = await $.ui.mount({
    ...BAND,
    props: { ...BAND.props, hasSurvey: true },
    surface: 'terminal',
  })
  expect(await ui.find({ type: 'Text', text: /survey/ })).toBeDefined()
  await ui.unmount()
})

const POST = 'mcp__claude-code-remote__send_message'
const SHARED = {
  tool: POST,
  session_id: '@parent',
  visibility: 'posted_to_shared_channel',
} as const

test('a thread post to the project chat carries the progress line', async ($, on) => {
  const sent: unknown[] = []
  on('session.usage', () => USAGE)
  on('tool.call', { tool: POST }, (_, e) => {
    sent.push((e as { message?: unknown }).message)

    return { result: {} }
  })
  on('tool.call', () => ({ result: {} }))
  await $.tool.call({
    tool: PLAN,
    items: [
      { content: 'One', status: 'completed' },
      { content: 'Two', status: 'in_progress' },
    ],
  })
  await $.tool.call({ ...SHARED, message: 'Done so far.\n' })
  await $.tool.call({ ...SHARED, visibility: 'private', message: 'A note.' })

  expect(sent[0]).toBe(
    'Done so far.\n\n' +
      'Step 2 of 2 ▰▰▰▰▰▱▱▱▱▱ 50%  ·  ' +
      'Context ▰▰▰▱▱▱▱▱▱▱ 34% · 68k / 200k',
  )
  expect(sent[1]).toBe('A note.')
})

test('a thread turn ends on the progress line, any other on its answer', async ($, on) => {
  on('session.usage', () => USAGE)
  on('tool.call', () => ({ result: {} }))
  on('turn.complete', () => ({ text: 'The answer.' }))

  const plain = await $.turn.complete({ ...ended('main'), agentId: undefined })
  expect(plain.text).toBe('The answer.')

  await $.tool.call({ ...SHARED, message: 'Posted.' })

  const thread = await $.turn.complete({ ...ended('main'), agentId: undefined })
  expect(thread.text).toBe('Context ▰▰▰▱▱▱▱▱▱▱ 34% · 68k / 200k')
})
