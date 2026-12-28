import assert from "node:assert/strict"
import test from "node:test"
import { barFill, summarize, type Message } from "../activity.ts"

const tool = (name: string, status: string) => ({ type: "tool", name, state: { status } })

test("one turn with three assistant messages and one running tool", () => {
  const messages: Message[] = [
    { type: "user", time: { created: 0 } },
    { type: "assistant", time: { created: 1 }, agent: "build", content: [tool("read", "completed")] },
    { type: "assistant", time: { created: 2 }, agent: "build", content: [tool("edit", "error")] },
    { type: "assistant", time: { created: 3 }, agent: "build", content: [tool("bash", "running"), { type: "text" }] },
  ]
  const stats = summarize(messages)
  assert.equal(stats.steps, 3)
  assert.equal(stats.toolsDone, 2)
  assert.deepEqual(stats.toolsRunning, ["bash"])
  assert.equal(stats.agent, "build")
  assert.equal(stats.capped, false)
})

test("only the last turn counts", () => {
  const messages: Message[] = [
    { type: "user", time: { created: 1 } },
    { type: "assistant", time: { created: 2 }, agent: "build", content: [tool("read", "completed")] },
    { type: "assistant", time: { created: 3 }, agent: "build", content: [tool("grep", "completed")] },
    { type: "user", time: { created: 10 } },
    { type: "assistant", time: { created: 11 }, agent: "plan", content: [tool("bash", "streaming")] },
  ]
  const stats = summarize(messages)
  assert.equal(stats.steps, 1)
  assert.equal(stats.toolsDone, 0)
  assert.deepEqual(stats.toolsRunning, ["bash"])
  assert.equal(stats.agent, "plan")
})

test("empty list", () => {
  assert.deepEqual(summarize([]), { steps: 0, toolsDone: 0, toolsRunning: [], capped: false })
})

test("assistant messages with no user message are capped", () => {
  const messages: Message[] = [
    { type: "assistant", time: { created: 1 }, agent: "build", content: [tool("read", "completed")] },
    { type: "assistant", time: { created: 2 }, agent: "build" },
  ]
  const stats = summarize(messages)
  assert.equal(stats.steps, 2)
  assert.equal(stats.capped, true)
})

test("barFill is null at zero steps and steps over steps plus one otherwise", () => {
  assert.equal(barFill(null), null)
  assert.equal(barFill({ steps: 0, toolsDone: 0, toolsRunning: [], capped: false }), null)
  assert.deepEqual(barFill({ steps: 2, toolsDone: 0, toolsRunning: [], capped: false }), { value: 2, max: 3 })
})
