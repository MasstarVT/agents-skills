import { Plugin } from "@opencode/plugin"
import { homedir } from "node:os"
import { join } from "node:path"
import { check, loadBlocklist } from "./guard.ts"

const DIR = process.env.IDENTITY_GUARD_DIR ?? join(homedir(), ".config", "opencode", "identity-guard")

export default Plugin.define({
  id: "identity-guard",
  async setup(ctx) {
    await ctx.tool.hook("execute.before", (event) => {
      // Re-read per call so blocklist edits take effect without a restart.
      const input = (event.input ?? {}) as Record<string, unknown>
      const cwd =
        typeof input.cwd === "string" ? input.cwd : typeof input.workdir === "string" ? input.workdir : ctx.location.directory
      const reason = check({ tool: event.tool, input, cwd, list: loadBlocklist(DIR) })
      if (reason) throw new Error(reason)
    })
  },
})
