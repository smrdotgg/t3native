// The world of the videos: a shop whose checkout is slow, and an agent that finds out why. It is what the
// video of t3tui shows, at the same pace, for scripts/demo.mjs to serve to the app itself.
import { commands } from "../../scripts/demo_shell.mjs"
import { at, folders, item, providers as everyone, usageOf } from "../../scripts/demo_world.mjs"

export { folders, usageOf }
export const servers = []
export const tasks = () => []

const wait = (ms) => new Promise((done) => setTimeout(done, ms))
const now = () => new Date().toISOString()

export function providers() {
  const claude = everyone()[0]
  const week = claude.usageLimits.windows[1]
  claude.usageLimits.windows = [{ ...claude.usageLimits.windows[0], label: "5 hours" }, { ...week, label: "Week" }, { ...week, id: "seven_day_opus", label: "Opus", usedPercent: 78 }]
  return [claude]
}

export const projects = [{
  id: "shop", title: "shop", workspaceRoot: "/home/dev/shop",
  scripts: [{ id: "dev", name: "Dev server", command: "npm run dev", icon: "play" }, { id: "bench", name: "Benchmark", command: "npm run bench", icon: "test" }],
}]

const tree = (branch) => `/home/dev/.t3/worktrees/shop/${branch}`
const row = (id, title, minutes, more = {}) => ({
  id, projectId: "shop", title, status: "completed", activityRunStatus: null, branch: "main", worktreePath: null, modelSelection: { instanceId: "claude", model: "claude-opus-5-6" },
  runtimeMode: "full-access", interactionMode: "default", lineage: { relationshipToParent: null }, pendingRuntimeRequest: null,
  createdAt: at(minutes + 30), latestUserMessageAt: at(minutes + 5), latestRunCompletedAt: at(minutes), lastVisitedAt: at(0),
  archivedAt: null, deletedAt: null, settledOverride: null, settledAt: null, snoozedUntil: null, pinnedAt: null, pullRequests: [], ...more,
})
const running = (minutes) => ({ status: "running", activityRunStatus: "running", latestUserMessageAt: at(minutes), latestRunCompletedAt: null })

export const threads = () => [
  row("dark", "Dark mode for receipts", 44.2, { branch: "dark-receipts" }),
  row("env", "Read the port from .env", 26.2, { branch: "port-env", pinnedAt: at(50), pinOrderKey: "a0" }),
  row("ci", "Why does CI flake?", 130),
  row("node", "Upgrade to Node 24", 305, { branch: "node-24" }),
  row("hooks", "Retry failed webhooks", 6.2, { ...running(6.2), branch: "webhooks", worktreePath: tree("webhooks"), runtimeMode: "approval-required" }),
  row("docker", "Trim the Docker image", 18.2, { ...running(18.2), branch: "docker" }),
  row("cart", "Rename the cart module", 600, { settledOverride: "settled", settledAt: at(300) }),
  row("footer", "Fix the footer on phones", 1500, { settledOverride: "settled", settledAt: at(900) }),
]

const context = (usedTokens) => [{ id: "pt", contextUsage: { usedTokens, maxTokens: 200_000 } }]
const file = (path) => ({ file_path: `/home/dev/shop/${path}` })
const CHECKOUT_DIFF = `--- a/src/checkout.ts
+++ b/src/checkout.ts
@@ -14,10 +14,15 @@ import { db } from "./db"
 
 /** What the cart costs, in cents. */
 export async function total(cart: Cart): Promise<number> {
-  let sum = 0
-  for (const line of cart.lines)
-    sum += line.count * (await priceOf(line.id))
-  return sum
+  // One query for all of them, however many there are.
+  const ids = cart.lines.map((line) => line.id)
+  const prices = await db.prices.where({ id: ids })
+
+  const missing = ids.find((id) => !prices.has(id))
+  if (missing !== undefined) {
+    throw new NoPrice(missing)
+  }
+  return sum(cart.lines, (line) => line.count * prices.get(line.id))
 }
 
 /** Takes the money, and then makes the order. */
`
const count = (diff, sign) => diff.split("\n").filter((line) => line.startsWith(sign) && !line.startsWith(sign.repeat(3))).length
const [ADDED, TAKEN] = [count(CHECKOUT_DIFF, "+"), count(CHECKOUT_DIFF, "-")]
export const DIFF = `diff --git a/src/checkout.ts b/src/checkout.ts\nindex 1f2e3d4..5a6b7c8 100644\n${CHECKOUT_DIFF}`

const MIGRATION = "psql $DATABASE_URL -f migrations/0042_webhook_retries.sql"

/** What was said in the threads that are only passed by. */
const TALKS = {
  env: ["The port is written into the code. Read it from the environment.", "The server now reads `PORT`, and takes 3000 where there is none."],
  dark: ["Receipts are blinding at night. Give them a dark mode.", "Receipts now follow the theme of the phone. Printed ones stay white."],
  ci: ["CI fails about one time in ten. Why?", "Two tests write to the same table at the same time. Each now has a table of its own."],
  node: ["Upgrade to Node 24.", "All of it runs on Node 24. Two packages had to go up with it."],
}

export function contents(id) {
  if (id === "hooks") {
    return {
      runs: [{ id: "r1", status: "running", startedAt: at(6.2), completedAt: null }], providerThreads: context(61_000),
      items: [
        item("user_message", { text: "When a webhook fails, try it again: after a minute, then ten, then an hour.", createdBy: "user", attachments: [] }),
        item("dynamic_tool", { toolName: "Read", title: "Read", input: file("src/webhooks.ts"), output: "…" }),
        item("file_change", { fileName: "/home/dev/shop/src/webhooks.ts", additions: 34, deletions: 6 }),
        item("file_change", { fileName: "/home/dev/shop/migrations/0042_webhook_retries.sql", additions: 7, deletions: 0 }),
        item("command_execution", { input: "npm test webhooks", output: "ok", exitCode: 0 }),
        item("assistant_message", { streaming: false, text: "The retries are in, and tested. They keep their place in a table of their own, so a restart loses none. **The table has to be made before this can run.**" }),
      ],
    }
  }
  const [text, answer] = TALKS[id] ?? ["", ""]
  return {
    runs: [{ id: "r1", status: "completed", startedAt: at(49), completedAt: at(44) }], providerThreads: context(32_000),
    items: [item("user_message", { text, createdBy: "user", attachments: [] }), item("assistant_message", { streaming: false, text: answer })],
  }
}

let fixed = false
export function gitOf(cwd) {
  const branch = cwd.includes("webhooks") ? "webhooks" : cwd.includes("fast-checkout") ? "fast-checkout" : "main"
  const changed = branch === "webhooks" ? [{ path: "src/webhooks.ts", insertions: 51, deletions: 6 }] : branch === "fast-checkout" && fixed ? [{ path: "src/checkout.ts", insertions: ADDED, deletions: TAKEN }] : []
  const sum = (key) => changed.reduce((all, each) => all + each[key], 0)
  return {
    _tag: "snapshot",
    local: { isRepo: true, refName: branch, isDefaultRef: branch === "main", hasPrimaryRemote: true, hasWorkingTreeChanges: changed.length > 0, workingTree: { files: changed, fileCount: changed.length, insertions: sum("insertions"), deletions: sum("deletions") } },
    remote: { hasUpstream: true, aheadCount: 0, behindCount: 0, aheadOfDefaultCount: 0, pr: null },
  }
}

/** The new thread: it measures, finds it, fixes it and measures again. Another thread needs an answer meanwhile. */
export async function work({ id, text, held, put, patch, event, read, look }) {
  const began = performance.now()
  /** Waits until so many ms after the start, so that no delay adds up. */
  const until = (ms) => wait(Math.max(0, began + ms - performance.now()))
  const runId = "n1"
  fixed = false
  const step = (type, more) => {
    const value = item(type, { runId, ...more, status: "running", startedAt: now(), completedAt: null })
    put(id, value)
    return (done = {}) => put(id, { ...value, ...done, status: "completed", completedAt: now() })
  }
  const plan = (done) => {
    const names = ["Measure it", "Find the slow part", "Fix it", "Run the tests"]
    const value = { id: "pl", kind: "todo_list", status: "active", runId, steps: names.map((text, at) => ({ id: String(at), text, status: at < done ? "completed" : at === done ? "running" : "pending" })) }
    held(id).plans = [value]
    event(id, "plan.updated", value)
  }
  /** Writes it out in so many ms. */
  const say = async (text, from, ms) => {
    const reply = item("assistant_message", { runId, status: "running", streaming: true, text: "", startedAt: now(), completedAt: null })
    put(id, reply)
    const pieces = text.match(/\s*\S+/g)
    for (const [index, chunk] of pieces.entries()) {
      read(id, { kind: "text-delta", target: "turn-item", id: reply.id, offset: reply.text.length, chunk, done: false, updatedAt: now() })
      reply.text += chunk
      await until(from + (ms * (index + 1)) / pieces.length)
    }
    put(id, { ...reply, status: "completed", streaming: false, completedAt: now() })
  }

  put(id, item("user_message", { runId, startedAt: now(), completedAt: now(), text, createdBy: "user", attachments: [] }))
  const run = { id: runId, status: "running", startedAt: now(), completedAt: null }
  held(id).runs.push(run)
  held(id).providerThreads = context(18_000)
  event(id, "run.created", run)
  patch(id, { title: "Speed up checkout", branch: "fast-checkout", worktreePath: tree("fast-checkout"), status: "running", activityRunStatus: "running" })
  await until(500)
  plan(0)
  let done = step("reasoning", { text: "I should measure it first.", streaming: false })
  await until(950)
  done()
  done = step("dynamic_tool", { toolName: "Read", title: "Read", input: file("src/checkout.ts") })
  await until(1300)
  done({ output: "…" })
  done = step("command_execution", { input: "npm run bench checkout", output: "", exitCode: null })
  await until(2200)
  done({ output: "p95 1840 ms", exitCode: 0 })
  plan(1)
  done = step("file_search", { pattern: "priceOf\\(" })
  await until(2550)
  done({ results: [{ fileName: "/home/dev/shop/src/checkout.ts", line: 18 }, { fileName: "/home/dev/shop/src/cart.ts", line: 41 }] })
  await say("Found it. Every line of the cart asks the database for its price, one after the other: 60 lines, 60 queries. I'll ask for them all at once.", 2550, 700)
  plan(2)

  // The other thread wants to run something, and so waits for somebody.
  const asked = item("approval_request", { requestId: "q1", requestKind: "command", prompt: MIGRATION, reason: "It makes the table that retries are kept in.", status: "running", completedAt: null, options: [{ decision: "accept", label: "Allow once" }, { decision: "acceptForSession", label: "Allow for this session" }, { decision: "decline", label: "Decline" }] })
  held("hooks").runtimeRequests = [{ id: "q1", status: "pending" }]
  event("hooks", "runtime-request.updated", { id: "q1", status: "pending" })
  put("hooks", asked)
  patch("hooks", { pendingRuntimeRequest: { id: "q1", kind: "command" } })
  done = step("file_change", { fileName: "/home/dev/shop/src/checkout.ts", additions: ADDED, deletions: TAKEN, diffStr: CHECKOUT_DIFF })
  await until(3850)
  done()
  fixed = true
  look()

  await until(6550)
  put("hooks", item("command_execution", { input: MIGRATION, output: "", exitCode: null, status: "running", startedAt: now(), completedAt: null }))
  await until(7750)
  plan(3)
  done = step("command_execution", { input: "npm test", output: "", exitCode: null })
  await until(8450)
  done({ output: "ok", exitCode: 0 })
  done = step("command_execution", { input: "npm run bench checkout", output: "", exitCode: null })
  await until(9050)
  done({ output: "p95 38 ms", exitCode: 0 })
  plan(4)
  await say("Checkout now takes **38 ms** instead of 1,840. The prices come from one query, whatever the size of the cart:\n\n```ts\nconst ids = cart.lines.map((line) => line.id)\nconst prices = await db.prices.where({ id: ids })\nreturn sum(cart.lines, (line) => line.count * prices.get(line.id))\n```\n\n- A product without a price still stops the order, as before\n- All 214 tests pass", 9050, 1500)
  Object.assign(run, { status: "completed", completedAt: now() })
  event(id, "run.updated", { ...run })
  patch(id, { status: "completed", activityRunStatus: null, latestRunCompletedAt: now(), lastVisitedAt: now() })
}

commands["npm run bench"] = async (shell) => {
  const bar = (label, before, after) => {
    const wide = (ms) => "█".repeat(Math.max(1, Math.round(ms / 50)))
    return `  ${label}  \x1b[90mbefore\x1b[0m  \x1b[31m${wide(before)}\x1b[0m ${before} ms\r\n       \x1b[90mafter\x1b[0m   \x1b[32m${wide(after)}\x1b[0m \x1b[1m${after} ms\x1b[0m\r\n`
  }
  shell.say("\r\n> shop@2.4.0 bench\r\n> node bench/checkout.ts\r\n\r\n")
  await wait(300)
  shell.say(bar("p50", 1210, 24))
  await wait(350)
  shell.say(bar("p95", 1840, 38))
  await wait(350)
  shell.say("\r\n\x1b[32m✓\x1b[0m \x1b[1m48 times as fast\x1b[0m\r\n\r\n")
}
