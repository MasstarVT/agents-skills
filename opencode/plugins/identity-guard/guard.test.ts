import assert from "node:assert/strict"
import { createHash } from "node:crypto"
import { execFileSync } from "node:child_process"
import { mkdtempSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import test from "node:test"
import { blocklistFromJson, check, GIT_RE, hits, loadBlocklist, REASON, strings } from "./guard.ts"

const sha = (text: string) => createHash("sha256").update(text).digest("hex")
const SECRET = "bobsecret"
const list = blocklistFromJson({ any: [sha(SECRET)], identity_only: [sha("hiddenonly")] })

test("content tools block a blocked token anywhere except path fields", () => {
  assert.equal(check({ tool: "write", input: { path: `C:/x/${SECRET}.txt`, content: "hello" }, cwd: "", list }), null)
  assert.equal(check({ tool: "write", input: { path: "C:/x/a.txt", content: `hi ${SECRET}` }, cwd: "", list }), REASON)
  assert.equal(check({ tool: "edit", input: { filePath: "a.txt", newString: SECRET }, cwd: "", list }), REASON)
  assert.equal(check({ tool: "read", input: { path: "a.txt", content: SECRET }, cwd: "", list }), null)
})

test("identity-only words stay out of content checks", () => {
  assert.equal(check({ tool: "write", input: { content: "hiddenonly" }, cwd: "", list }), null)
  assert.equal(hits("hiddenonly", list), false)
  assert.equal(hits("hiddenonly", list, true), true)
})

test("empty blocklist is a no-op", () => {
  assert.equal(check({ tool: "write", input: { content: SECRET }, cwd: "", list: blocklistFromJson({}) }), null)
})

test("strings skips path-like keys recursively", () => {
  const found = [...strings({ path: "skip", nested: [{ filePath: "skip", text: "keep" }] })]
  assert.deepEqual(found, ["keep"])
})

test("only git-ish shell commands are inspected", () => {
  assert.equal(check({ tool: "shell", input: { command: `echo ${SECRET}` }, cwd: "", list }), null)
  assert.equal(check({ tool: "shell", input: { command: `git commit -m "${SECRET}"` }, cwd: "", list }), REASON)
  assert.equal(GIT_RE.test("git status"), false)
  assert.equal(GIT_RE.test("git push origin main"), true)
  assert.equal(GIT_RE.test("gh pr create"), true)
})

test("git identity and unpushed authors are checked against identity-only words", () => {
  const repo = mkdtempSync(join(tmpdir(), "identity-guard-"))
  execFileSync("git", ["init", "-q"], { cwd: repo })
  execFileSync("git", ["config", "user.email", "masstarvt@users.noreply.github.com"], { cwd: repo })
  execFileSync("git", ["config", "user.name", "hiddenonly"], { cwd: repo })
  const reason = check({ tool: "shell", input: { command: "git commit -m x" }, cwd: repo, list })
  assert.match(reason ?? "", /user\.name\/user\.email is the real identity/)

  execFileSync("git", ["config", "user.name", "MasstarVT"], { cwd: repo })
  writeFileSync(join(repo, "a.txt"), "x")
  execFileSync("git", ["add", "a.txt"], { cwd: repo })
  execFileSync("git", ["commit", "-q", "-m", "init"], { cwd: repo })
  assert.equal(check({ tool: "shell", input: { command: "git commit -m y" }, cwd: repo, list }), null)
})

test("loadBlocklist reads hashed json from a directory", () => {
  const dir = mkdtempSync(join(tmpdir(), "identity-guard-dir-"))
  writeFileSync(join(dir, "blocked.json"), JSON.stringify({ any: [sha(SECRET)], identity_only: [] }))
  assert.equal(hits(SECRET, loadBlocklist(dir)), true)
  assert.equal(hits("other", loadBlocklist(dir)), false)
})
