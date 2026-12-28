import plugin from "@opencode/plugin"
import ui from "@opencode/ui"
import { barFill, summarize, type TurnStats } from "./activity.ts"

const WORKING = new Set(["busy", "waiting-permission", "waiting-question"])
const ROW = { w: "full", gap: 3 } as const
const WEAK = { size: 11, color: "text-weak" } as const

export default plugin.defineWindow((ctx) => {
  const sessions = ctx.GetService("Sessions")
  const server = ctx.GetService("Server")
  const changed = ctx.CreateSignal()
  const stats = new Map<string, TurnStats>()
  let live = true
  let lastIds = ""

  ctx.Disposing.Connect(() => (live = false))

  function rowsFor(rootId: string): { session: Session; depth: number }[] {
    const root = sessions.Get(rootId)
    if (root === null) return []
    const all = sessions.List()
    const rows: { session: Session; depth: number }[] = []
    const seen = new Set([root.id])
    let level = [root]
    for (let depth = 0; depth <= 3 && level.length > 0; depth += 1) {
      for (const session of level) {
        if (session.busy || (session.status !== undefined && WORKING.has(session.status))) rows.push({ session, depth })
      }
      const parents = new Set(level.map((session) => session.id))
      level = all.filter((session) => session.parentId !== undefined && parents.has(session.parentId) && !seen.has(session.id))
      for (const session of level) seen.add(session.id)
    }
    return rows
  }

  task.spawn(async () => {
    while (live) {
      await task.wait(1.2)
      const routed = sessions.Routed()?.id
      if (!live || routed === undefined || !server.IsLive()) continue
      const ids = rowsFor(routed).map((row) => row.session.id)
      const key = ids.join(",")
      if (key !== lastIds) {
        lastIds = key
        changed.Fire()
      }
      if (ids.length === 0) continue
      for (const id of ids) {
        try {
          const res = await server.RequestAsync("GET", "/api/session/" + server.EncodeUri(id) + "/message?order=desc&limit=50")
          if (res.ok && res.json?.data) stats.set(id, summarize(res.json.data))
        } catch {
          continue
        }
      }
      changed.Fire()
    }
  })

  ctx.AddSlot({
    id: "strip",
    at: "composer.before",
    render: (view, props) => {
      if (props.sessionId === undefined || props.draft === true) return null
      const rows = rowsFor(props.sessionId)
      if (rows.length === 0) return null
      const keys = rows.map(({ session, depth }) => [session.id, session.status, session.messagesVersion, session.title, depth].join(":"))
      const version = (sessions.Routed()?.id ?? "") + changed.Version() + keys.join("|")
      return view.Memo("strip", version, () => {
        const children: UiNode[] = []
        if (rows.length > 1) children.push(ui.text(rows.length + " agents working", { size: 11, weight: "semibold", color: "text-weak" }))
        for (const { session, depth } of rows) {
          const turn = stats.get(session.id) ?? null
          const running = turn === null ? [] : turn.toolsRunning
          const name = session.agent ?? "agent"
          const line: UiNode[] = [ui.text(name, { size: 12, weight: "semibold" })]
          if (depth > 0) line.push(ui.text(session.title.slice(0, 48), { size: 12, color: "text-weak" }))
          if (turn !== null && turn.steps > 0) line.push(ui.text("step " + turn.steps, WEAK))
          if (running.length > 0) line.push(ui.text("· " + running[running.length - 1], WEAK))
          const tone = session.status === "waiting-permission" ? "warning" : depth > 0 ? "neutral" : "accent"
          const steps = turn === null ? 0 : turn.steps
          children.push(
            ui.col({ ...ROW, pl: depth * 12 }, [ui.row({ w: "full", align: "center", gap: 8 }, line), ui.progressBar({ ...(barFill(turn) ?? { indeterminate: true }), height: 4, tone, label: name + " step " + steps })]),
          )
        }
        return ui.col({ w: "full", pad: 12, gap: 6, fill: "surface-1" }, children)
      })
    },
  })
})
