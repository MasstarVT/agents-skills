import assert from "node:assert/strict"
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import test from "node:test"
import { extractContext, postToolUsePayload, resolveLauncher, runHook, sessionUUID, stopPayload } from "../hook.ts"

test("sessionUUID is stable and uuid-shaped", () => {
  const a = sessionUUID("ses_abc")
  assert.equal(a, sessionUUID("ses_abc"))
  assert.match(a, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-8[0-9a-f]{3}-[0-9a-f]{12}$/)
  assert.notEqual(a, sessionUUID("ses_xyz"))
})

test("postToolUsePayload maps write and edit args, ignores other tools", () => {
  const write = postToolUsePayload("ses_1", "C:/proj", "write", { path: "C:/proj/a.html", content: "<h1>hi</h1>" })
  assert.equal(write?.hook_event_name, "PostToolUse")
  assert.equal(write?.tool_name, "Write")
  assert.equal((write?.tool_input as any).file_path, "C:/proj/a.html")
  assert.equal((write?.tool_input as any).content, "<h1>hi</h1>")

  const edit = postToolUsePayload("ses_1", "C:/proj", "edit", { path: "C:/proj/a.html", oldString: "a", newString: "b", replaceAll: true })
  assert.equal(edit?.tool_name, "Edit")
  assert.equal((edit?.tool_input as any).old_string, "a")
  assert.equal((edit?.tool_input as any).new_string, "b")
  assert.equal((edit?.tool_input as any).replace_all, true)

  assert.equal(postToolUsePayload("ses_1", "C:/proj", "shell", { command: "echo hi" }), null)
  assert.equal(postToolUsePayload("ses_1", "C:/proj", "edit", { path: "C:/proj/a.html" }), null)
})

test("stopPayload marks the pass non-reentrant", () => {
  const p = stopPayload("ses_1", "C:/proj")
  assert.equal(p.hook_event_name, "Stop")
  assert.equal(p.stop_hook_active, false)
})

test("extractContext reads hook output shapes", () => {
  assert.equal(extractContext(""), null)
  assert.equal(extractContext("not json"), null)
  assert.equal(extractContext(JSON.stringify({})), null)
  assert.equal(extractContext(JSON.stringify({ hookSpecificOutput: { additionalContext: "hi" } })), "hi")
  assert.equal(extractContext(JSON.stringify({ decision: "block", reason: "why" })), "why")
})

test("resolveLauncher prefers project skill over global", () => {
  const root = mkdtempSync(join(tmpdir(), "imp-launcher-"))
  try {
    const home = join(root, "home")
    const project = join(root, "project")
    const globalScript = join(home, ".config", "opencode", "skills", "impeccable", "scripts", "impeccable.cmd")
    mkdirSync(join(home, ".config", "opencode", "skills", "impeccable", "scripts"), { recursive: true })
    writeFileSync(globalScript, "")
    assert.equal(resolveLauncher(project, "win32", home), globalScript)

    const projectScript = join(project, ".opencode", "skills", "impeccable", "scripts", "impeccable.cmd")
    mkdirSync(join(project, ".opencode", "skills", "impeccable", "scripts"), { recursive: true })
    writeFileSync(projectScript, "")
    assert.equal(resolveLauncher(project, "win32", home), projectScript)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test("engine round-trip: bad UI edit reports per-edit then stop-pass findings", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "imp-engine-"))
  const launcher = resolveLauncher(dir)
  if (!existsSync(launcher)) {
    rmSync(dir, { recursive: true, force: true })
    t.skip("impeccable launcher not installed")
    return
  }
  t.after(() => rmSync(dir, { recursive: true, force: true }))

  const html =
    '<!doctype html><html><body><h1 style="background: linear-gradient(90deg,#f00,#00f); -webkit-background-clip: text; background-clip: text; color: transparent; font-family: Inter, sans-serif;">Hello</h1></body></html>'
  const file = join(dir, "index.html")
  writeFileSync(file, html)
  const sid = "ses_roundtrip"

  const post = postToolUsePayload(sid, dir, "write", { path: file, content: html })
  assert.ok(post)
  const postText = extractContext(await runHook(launcher, post!))
  assert.match(postText ?? "", /gradient-text/)

  const stopText = extractContext(await runHook(launcher, stopPayload(sid, dir)))
  assert.match(stopText ?? "", /overused-font/)

  // Dedup: a second stop pass for the same session is silent.
  assert.equal(extractContext(await runHook(launcher, stopPayload(sid, dir))), null)
})
