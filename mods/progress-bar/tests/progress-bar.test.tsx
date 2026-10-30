import { expect, test } from 'claude-code/testing'

const BAND = {
  plugin: 'progress-bar',
  component: 'AbovePrompt',
  props: {
    hasSurvey: false,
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
