/** What every design says, so that it is said once. */
import version from "../../core/version.blood?raw"
import { HOST } from "../scripts/branch.mjs"
import speed from "./speed.json"

const host = process.env["SITE_HOST"] ?? HOST

/** Whether this is a branch's website, or one that is being worked on. */
export const PREVIEW = host !== HOST || import.meta.env.DEV
export const COMMIT = process.env["GITHUB_SHA"] ?? ""
export const VERSION = /VERSION: str = "(.*)"/.exec(version)?.[1] ?? ""
export const REPO = "https://github.com/smrdotgg/t3tui"
export const T3CODE = "https://github.com/pingdotgg/t3code"
export const TWITTER = "https://x.com/smrdotgg"
export const BLOOD = "https://blood-lang.org"

// A branch's own address, so that what it says to run can be tried before it is out.
const at = `https://${host}`
export const INSTALL = {
  tui: { unix: `curl -fsSL ${at}/install.sh | sh`, windows: `irm ${at}/install.ps1 | iex` },
  gui: { unix: `curl -fsSL ${at}/install-desk.sh | sh`, windows: `irm ${at}/install-desk.ps1 | iex` },
}

/** In ms, from scripts/speed.py. */
export const FRAME = speed.frame.median
export const READY = speed.ready.median
export const KEY = speed.key.median
export const MEMORY = speed.memoryMB
export const ms = (value: number) => value.toFixed(1)
export const MEASURED = `t3tui ${speed.version} on Linux, on a ${/Xeon/.test(speed.processor) ? "2.9 GHz Xeon" : speed.processor}, with the server on the same machine. Median of ${speed.ready.runs} starts.`
export const MEASURED_BY = `${REPO}/blob/main/scripts/speed.py`
