import { createHash } from "node:crypto"
import { execFileSync } from "node:child_process"
import { readFileSync } from "node:fs"
import { join } from "node:path"

// Blocked words are SHA-256 hashes only; the real name never sits in this file.
export interface Blocklist {
  any: Set<string>
  identityOnly: Set<string>
}

export interface CheckInput {
  tool: string
  input: Record<string, unknown> | null | undefined
  cwd: string
  list: Blocklist
}

export const REASON =
  "Identity guard: this would expose the user's real name or private email. Use MasstarVT / the noreply address instead. Never write, commit or push the real name."

const TOKEN = /[a-z0-9]+/g
export const GIT_RE =
  /\bgit\b[^|;&\n]*\b(commit|tag|push|config|filter-branch|filter-repo|rebase|am|merge)\b|\bgh\s+(pr|issue|repo|release)\b/
// `path` is skipped so a blocked word in a filename doesn't block edits to every other file.
const SKIP_KEYS = new Set(["file_path", "filePath", "path"])
const CONTENT_TOOLS = new Set(["write", "edit", "multiedit", "notebookedit", "artifact", "apply_patch", "patch"])
const SHELL_TOOLS = new Set(["shell", "bash", "powershell", "terminal"])

const sha = (text: string) => createHash("sha256").update(text).digest("hex")

export function loadBlocklist(dir: string): Blocklist {
  try {
    const raw = JSON.parse(readFileSync(join(dir, "blocked.json"), "utf8"))
    return { any: new Set(raw.any ?? []), identityOnly: new Set(raw.identity_only ?? []) }
  } catch {
    return { any: new Set(), identityOnly: new Set() }
  }
}

export function hits(text: string, list: Blocklist, includeIdentityOnly = false): boolean {
  for (const token of text.toLowerCase().match(TOKEN) ?? []) {
    const h = sha(token)
    if (list.any.has(h) || (includeIdentityOnly && list.identityOnly.has(h))) return true
  }
  return false
}

export function* strings(value: unknown): Generator<string> {
  if (typeof value === "string") yield value
  else if (Array.isArray(value)) for (const item of value) yield* strings(item)
  else if (value !== null && typeof value === "object") {
    for (const [key, item] of Object.entries(value)) {
      if (SKIP_KEYS.has(key)) continue
      yield* strings(item)
    }
  }
}

function git(cwd: string, args: string[]): string {
  try {
    return execFileSync("git", args, { cwd: cwd || undefined, encoding: "utf8", timeout: 15_000, stdio: ["ignore", "pipe", "ignore"] })
  } catch {
    return ""
  }
}

export function check({ tool, input, cwd, list }: CheckInput): string | null {
  if (list.any.size === 0) return null
  const name = tool.toLowerCase()
  const data = input ?? {}

  if (CONTENT_TOOLS.has(name)) {
    for (const text of strings(data)) {
      if (hits(text, list)) return REASON
    }
    return null
  }

  if (!SHELL_TOOLS.has(name)) return null
  const command = typeof data.command === "string" ? data.command : ""
  if (!GIT_RE.test(command)) return null
  if (hits(command, list)) return REASON

  const dir = typeof data.cwd === "string" ? data.cwd : typeof data.workdir === "string" ? data.workdir : cwd
  const identity = git(dir, ["config", "user.name"]) + " " + git(dir, ["config", "user.email"])
  if (hits(identity, list, true)) {
    return "Identity guard: this repo's git user.name/user.email is the real identity. Fix it with git config user.name MasstarVT before committing or pushing."
  }
  if (/\bgit\b[^|;&\n]*\bpush\b/.test(command)) {
    const authors = git(dir, ["log", "--all", "--not", "--remotes", "--format=%an %ae %cn %ce"])
    if (hits(authors, list, true)) {
      return "Identity guard: commits about to be pushed have the real name/email as author or committer. Rewrite them to MasstarVT first."
    }
  }
  return null
}

export function blocklistFromJson(raw: unknown): Blocklist {
  const data = raw as { any?: string[]; identity_only?: string[] }
  return { any: new Set(data.any ?? []), identityOnly: new Set(data.identity_only ?? []) }
}
