import { spawn } from "node:child_process"
import { createHash } from "node:crypto"
import { existsSync } from "node:fs"
import { homedir } from "node:os"
import { join } from "node:path"

export interface HookPayload {
  hook_event_name: "PostToolUse" | "Stop"
  session_id: string
  cwd: string
  [key: string]: unknown
}

// opencode session ids (ses_...) as the UUID the engine keys hook sessions by.
export function sessionUUID(id: string): string {
  const h = createHash("sha256").update(`opencode:${id}`).digest("hex")
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`
}

export function resolveLauncher(projectDir: string, platform: string = process.platform, home: string = homedir()): string {
  const name = platform === "win32" ? "impeccable.cmd" : "impeccable"
  const candidates = [
    join(projectDir, ".opencode", "skills", "impeccable", "scripts", name),
    join(projectDir, ".claude", "skills", "impeccable", "scripts", name),
    join(home, ".config", "opencode", "skills", "impeccable", "scripts", name),
    join(home, ".claude", "skills", "impeccable", "scripts", name),
  ]
  return candidates.find((path) => existsSync(path)) ?? candidates[2]
}

const str = (value: unknown): string | undefined => (typeof value === "string" ? value : undefined)

export function postToolUsePayload(sessionID: string, cwd: string, tool: string, input: Record<string, unknown>): HookPayload | null {
  const filePath = str(input.path) ?? str(input.filePath) ?? str(input.file_path)
  if (!filePath) return null
  const base = { hook_event_name: "PostToolUse" as const, session_id: sessionUUID(sessionID), cwd }

  if (tool.toLowerCase() === "write") {
    return { ...base, tool_name: "Write", tool_input: { file_path: filePath, content: str(input.content) ?? "" }, tool_response: {} }
  }
  if (tool.toLowerCase() === "edit") {
    const oldString = str(input.oldString) ?? str(input.old_string)
    const newString = str(input.newString) ?? str(input.new_string)
    if (oldString === undefined || newString === undefined) return null
    const replaceAll = input.replaceAll === true || input.replace_all === true
    return {
      ...base,
      tool_name: "Edit",
      tool_input: { file_path: filePath, old_string: oldString, new_string: newString, replace_all: replaceAll },
      tool_response: { filePath },
    }
  }
  return null
}

export function stopPayload(sessionID: string, cwd: string): HookPayload {
  return { hook_event_name: "Stop", session_id: sessionUUID(sessionID), cwd, stop_hook_active: false }
}

export function extractContext(stdout: string): string | null {
  const trimmed = stdout.trim()
  if (!trimmed) return null
  try {
    const parsed = JSON.parse(trimmed)
    const specific = parsed?.hookSpecificOutput ?? {}
    const text =
      specific.additionalContext ?? specific.additional_context ?? parsed?.additionalContext ?? parsed?.additional_context ?? (parsed?.decision === "block" ? parsed?.reason : null)
    return typeof text === "string" && text.trim() ? text : null
  } catch {
    return null
  }
}

export function runHook(
  launcher: string,
  payload: HookPayload,
  env: NodeJS.ProcessEnv = process.env,
  timeoutMs = 8000,
  platform: string = process.platform,
): Promise<string> {
  return new Promise((resolve) => {
    let out = ""
    let settled = false
    const finish = (value: string) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      resolve(value)
    }
    // .cmd launchers need cmd.exe on Windows; go through it directly to avoid shell-quoting surprises.
    const [file, args] =
      platform === "win32"
        ? [env.ComSpec ?? "cmd.exe", ["/d", "/s", "/c", `"${launcher}" hook`]]
        : [launcher, ["hook"]]
    const child = spawn(file, args, {
      env: { ...env, IMPECCABLE_SESSION_ID: payload.session_id },
      stdio: ["pipe", "pipe", "ignore"],
      windowsHide: true,
      windowsVerbatimArguments: platform === "win32",
    })
    const timer = setTimeout(() => {
      child.kill()
      finish("")
    }, timeoutMs)
    child.stdout.on("data", (chunk) => {
      out += chunk
    })
    child.on("error", () => finish(""))
    child.on("close", () => finish(out))
    child.stdin.on("error", () => {})
    child.stdin.end(JSON.stringify(payload))
  })
}
