import { Plugin } from "@opencode/plugin"
import { existsSync } from "node:fs"
import { join } from "node:path"

// Same reminder graphify's own OpenCode plugin sends, kept free of backticks and $(...)
// because it is prepended to the user's shell command inside double quotes.
export const REMINDER =
  "[graphify] knowledge graph at graphify-out/. For focused questions, run graphify query with your question (scoped subgraph, usually much smaller than GRAPH_REPORT.md) instead of grepping raw files. Read GRAPH_REPORT.md only for broad architecture context."

export default Plugin.define({
  id: "graphify",
  async setup(ctx) {
    const root = ctx.location.directory
    let reminded = false

    await ctx.tool.hook("execute.before", (event) => {
      if (reminded || event.tool !== "shell") return
      if (!existsSync(join(root, "graphify-out", "graph.json"))) return
      const input = event.input as { command?: unknown } | null | undefined
      if (input === null || input === undefined || typeof input.command !== "string") return
      // ';' not '&&': Windows PowerShell 5.1 rejects '&&' as a statement separator.
      input.command = 'echo "' + REMINDER + '" ; ' + input.command
      reminded = true
    })
  },
})
