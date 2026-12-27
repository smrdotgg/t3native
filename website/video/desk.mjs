// Records the video of T3 Desk for the website, on Linux: node video/desk.mjs <t3desk> <dark or light>
//   FFMPEG=…    an ffmpeg with libaom-av1, libx264 and x11grab (default: the one on the PATH)
//   STILLS=ms,… only takes pictures at these times, as PNGs
// It needs Xvfb, xdotool and a Vulkan driver, such as Mesa's that draws without a card. The app is the real
// one, used with a real pointer and keys. Its server is scripts/demo.mjs, in the world of ./shop.mjs.
import { execFileSync, spawn } from "node:child_process"
import { mkdirSync, mkdtempSync, rmSync, statSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"

const here = (path) => fileURLToPath(new URL(path, import.meta.url))
const [program, theme = "dark"] = process.argv.slice(2)
const ffmpeg = process.env.FFMPEG ?? "ffmpeg"
const work = process.env.WORK ?? here("../.video")
const PORT = "4793"
// At 160 %, the largest that the app has, this is a window of 1290 by 680 points. The page shows it at
// that size, and both sides are whole blocks of 16 for the encoders.
const [WIDTH, HEIGHT, ZOOM] = [2064, 1088, 160]
/** How long the scene is, and where in it the clip begins: where the answer is on screen, as with t3tui. */
const LENGTH = 24_000
const BEGINS = 14_750

const wait = (ms) => new Promise((done) => setTimeout(done, ms))
rmSync(work, { recursive: true, force: true })
mkdirSync(work, { recursive: true })
const kept = mkdtempSync(join(tmpdir(), "t3desk-video-"))
writeFileSync(join(kept, "desktop.json"), JSON.stringify({ theme, zoom: ZOOM, width: (WIDTH * 100) / ZOOM, height: (HEIGHT * 100) / ZOOM, sidebarWidth: 256, panelWidth: 520, drawerHeight: 270, shelves: { working: true }, lookForUpdates: false }))

// Any screen that is free.
const screen = spawn("Xvfb", ["-displayfd", "3", "-screen", "0", `${WIDTH}x${HEIGHT}x24`, "-nolisten", "tcp", "-noreset"], { stdio: ["ignore", "ignore", "ignore", "pipe"] })
const DISPLAY = `:${await new Promise((done) => screen.stdio[3].once("data", (data) => done(String(data).trim())))}`
const env = { ...process.env, DISPLAY, T3TUI_HOME: kept }
delete env.WAYLAND_DISPLAY
execFileSync("xsetroot", ["-cursor_name", "left_ptr"], { env: { ...env, XCURSOR_THEME: "Adwaita", XCURSOR_SIZE: "48" } })

process.env.DEMO_WORLD = here("./shop.mjs")
process.env.DEMO_PROMPT = "\x1b[1;32mdev@devbox\x1b[0m \x1b[1;34m~/shop\x1b[0m \x1b[35mfast-checkout\x1b[0m\r\n$ "
process.argv[2] = PORT
const { stage } = await import("../../scripts/demo.mjs")
const app = spawn(program, [`http://127.0.0.1:${PORT}/pair#token=GOODCODE`], { env, stdio: "inherit" })
const end = () => [app, screen].forEach((each) => each.kill())
process.on("exit", end)

const hand = (...words) => execFileSync("xdotool", words.map(String), { env })
let [x, y] = [WIDTH * 0.62, HEIGHT * 0.5]
/** Moves the pointer as a hand does: fast at first, and slower as it gets there. */
const move = async (toX, toY, ms = 350) => {
  const [fromX, fromY] = [x, y]
  const steps = Math.round(ms / 20)
  const words = []
  for (let step = 1; step <= steps; step++) {
    const part = 1 - (1 - step / steps) ** 3
    words.push("mousemove", Math.round(fromX + (toX - fromX) * part), Math.round(fromY + (toY - fromY) * part), "sleep", 0.02)
  }
  ;[x, y] = [toX, toY]
  await new Promise((done) => spawn("xdotool", words.map(String), { env, stdio: "ignore" }).on("exit", done))
}
const press = (key) => hand("key", key)
const click = async (at, ms) => {
  await move(...at, ms)
  hand("click", 1)
}
/** Types as a person does: not quite evenly, and slower after a word. */
const type = async (text) => {
  for (const [at, letter] of [...text].entries()) {
    const from = performance.now()
    hand("type", letter)
    await wait((letter === " " || letter === "." || at % 4 === 3 ? 100 : 50) - (performance.now() - from))
  }
}

/** Where things are in the window, in pixels. */
const PLACES = { hooks: [230, 312], allow: [1446, 673], checkout: [230, 716], away: [1240, 560], terminal: [1970, 36], changes: [1720, 382] }

await wait(5000)
hand("mousemove", x, y)
press("ctrl+n")
await wait(1200)

/** The scene, by what happens when. In ms from an empty new thread, and back to it. */
const scene = [
  [900, () => type("Checkout is slow. Find out why, and fix it.")],
  [4150, () => press("Return")],
  [7950, () => click(PLACES.hooks, 450)],
  [10_000, () => click(PLACES.allow, 400)],
  [11_250, () => click(PLACES.checkout, 350)],
  [12_600, () => move(...PLACES.away, 700)],
  [16_750, () => click(PLACES.terminal, 400)],
  [17_650, () => type("npm run bench")],
  [18_450, () => press("Return")],
  [20_300, () => press("ctrl+j")],
  [20_500, () => click(PLACES.changes, 350)],
  [22_650, () => press("ctrl+alt+b")],
  [23_150, () => press("ctrl+n")],
  // All is again as it was.
  [23_500, () => {
    stage.tell({ kind: "thread.removed", threadId: stage.rows.pop().id })
    stage.models.delete("hooks")
  }],
]
const stills = process.env.STILLS?.split(",").map(Number) ?? []
for (const time of stills) scene.push([time, () => spawn(ffmpeg, ["-y", "-v", "error", "-f", "x11grab", "-video_size", `${WIDTH}x${HEIGHT}`, "-i", DISPLAY, "-frames:v", "1", `${work}/still-${String(time).padStart(5, "0")}.png`], { env, stdio: "inherit" })])
scene.sort(([a], [b]) => a - b)

const raw = `${work}/raw.mkv`
// Its times are those of the clock, to find the scene in it.
const camera = stills.length > 0 ? null : spawn(ffmpeg, ["-y", "-v", "error", "-f", "x11grab", "-framerate", "25", "-video_size", `${WIDTH}x${HEIGHT}`, "-i", DISPLAY, "-copyts", "-c:v", "libx264rgb", "-preset", "ultrafast", "-qp", "0", raw], { env, stdio: ["pipe", "inherit", "inherit"] })
await wait(1500)
const from = Date.now()
// Twice, so that one whole round is in it, from the answer to the next time that it is there.
for (const round of stills.length > 0 ? [0] : [0, 1]) {
  await Promise.all(scene.map(async ([time, act]) => {
    const due = from + round * LENGTH + time
    await wait(Math.max(0, due - Date.now()))
    if (Date.now() - due > 60) console.log(`${Date.now() - due} ms late at ${time}`)
    if (round === 0 || time < BEGINS) await act()
  }))
  await wait(Math.max(0, from + (round === 0 ? LENGTH : LENGTH + BEGINS + 700) - Date.now()))
}
camera?.stdin.write("q")
if (camera) await new Promise((done) => camera.on("exit", done))
end()
rmSync(kept, { recursive: true, force: true })
if (!camera) process.exit(0)

const out = (name) => here(`../src/video/desk.${theme}.${name}`)
const size = (name) => console.log(name, `${Math.round(statSync(out(name)).size / 1024)} KB`)
const cut = `trim=start=${(from + BEGINS) / 1000}:duration=${LENGTH / 1000},setpts=PTS-STARTPTS`
const run = (name, ...options) => new Promise((done, fail) => {
  const all = ["-y", "-v", "error", "-copyts", "-i", raw, ...options, out(name)]
  spawn(ffmpeg, all, { stdio: "inherit" }).on("exit", (code) => (code === 0 ? done(size(name)) : fail(new Error(`${name}: ffmpeg ended with ${code}`))))
})
const film = ["-vf", `${cut},scale=out_color_matrix=bt709:out_range=tv,format=yuv420p`, "-color_primaries", "bt709", "-color_trc", "bt709", "-colorspace", "bt709", "-color_range", "tv", "-an", "-g", "9999", "-movflags", "+faststart"]
await Promise.all([
  run("webp", "-vf", cut, "-frames:v", "1", "-c:v", "libwebp", "-lossless", "1", "-compression_level", "6"),
  run("h264.mp4", ...film, "-c:v", "libx264", "-crf", process.env.H264_CRF ?? "20", "-preset", "veryslow", "-tune", "animation"),
  run("av1.mp4", ...film, "-c:v", "libaom-av1", "-crf", process.env.AV1_CRF ?? "26", "-b:v", "0", "-cpu-used", "5", "-row-mt", "1", "-tiles", "2x1", "-aom-params", "tune-content=screen:enable-palette=1:enable-intrabc=1"),
])
process.exit(0)
