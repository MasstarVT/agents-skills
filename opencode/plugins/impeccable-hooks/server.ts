import { Plugin } from "@opencode/plugin"
import { extractContext, postToolUsePayload, resolveLauncher, runHook, stopPayload } from "./hook.ts"

export default Plugin.define({
  id: "impeccable-hooks",
  async setup(ctx) {
    const projectDir = ctx.location.directory
    const launcher = resolveLauncher(projectDir)
    const touched = new Map<string, string>()
    const stopping = new Set<string>()

    await ctx.tool.hook("execute.after", async (event) => {
      const e = event as any
      if (e.status !== "completed") return
      const sessionID = typeof e.sessionID === "string" ? e.sessionID : ""
      if (!sessionID) return
      const payload = postToolUsePayload(sessionID, projectDir, String(e.tool ?? ""), (e.input ?? {}) as Record<string, unknown>)
      if (!payload) return
      touched.set(sessionID, projectDir)
      // A failing design check must never block the edit that triggered it.
      const text = extractContext(await runHook(launcher, payload, process.env, 8000))
      if (!text || !e.result) return
      if (typeof e.result.output === "string") e.result.output += "\n\n" + text
      if (Array.isArray(e.result.content)) e.result.content.push({ type: "text", text })
    })

    const controller = new AbortController()
    void (async () => {
      try {
        for await (const event of ctx.event.subscribe({ signal: controller.signal })) {
          const e = event as any
          if (e.type !== "session.execution.succeeded") continue
          const sessionID = e.data?.sessionID
          if (typeof sessionID !== "string" || touched.get(sessionID) !== projectDir || stopping.has(sessionID)) continue
          stopping.add(sessionID)
          try {
            const payload = stopPayload(sessionID, projectDir)
            const text = extractContext(await runHook(launcher, payload, process.env, 30000))
            if (text) await ctx.session.prompt({ sessionID, text })
          } catch {
            // Stop pass is best effort; never break or wedge the session.
          } finally {
            stopping.delete(sessionID)
          }
        }
      } catch {
        // Subscription ended on cleanup or shutdown.
      }
    })()

    return () => controller.abort()
  },
})
