import assert from "node:assert/strict"
import { spawn, spawnSync } from "node:child_process"
import { createHash } from "node:crypto"
import { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, utimesSync, writeFileSync } from "node:fs"
import { createServer } from "node:http"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"
import { after, before, test } from "node:test"

/** Run it with `node --test test/*.test.mjs`. install.sh with a made-up release. The real ones are installed when they are built, on every system. */
const skip = process.platform === "win32"
const work = mkdtempSync(join(tmpdir(), "t3tui-install-"))
const release = join(work, "release")
let downloads = 0
const server = createServer((request, response) => {
  if (request.url === "/latest") {
    response.writeHead(302, { location: "/tag/v99.0.0" })
    response.end()
    return
  }
  const file = join(release, (request.url ?? "").slice(1).replace(/^(t3tui|t3desk)-.*\.gz$/, "$1.tar.gz"))
  downloads += file.endsWith(".gz") ? 1 : 0
  response.writeHead(existsSync(file) ? 200 : 404)
  response.end(existsSync(file) ? readFileSync(file) : "")
})

function program(folder, version) {
  writeFileSync(join(folder, "t3tui"), `#!/bin/sh\n[ "$1" != --version ] || echo ${version}\n`)
  chmodSync(join(folder, "t3tui"), 0o755)
}

const mac = process.platform === "darwin"
const APP = mac ? "T3 Desk.app" : "t3desk"
const INSIDE = mac ? "Contents/MacOS/t3desk" : "t3desk"

/** Makes the T3 Desk of the release, which says that it is this version, or does not run for "". */
function deskOf(version) {
  const pack = join(release, "pack", APP)
  rmSync(join(release, "pack"), { recursive: true, force: true })
  mkdirSync(dirname(join(pack, INSIDE)), { recursive: true })
  writeFileSync(join(pack, INSIDE), version === "" ? "#!/bin/sh\necho 'libmissing.so.1 is not here' >&2\nexit 127\n" : `#!/bin/sh\necho ${version}\n`)
  chmodSync(join(pack, INSIDE), 0o755)
  if (!mac) {
    mkdirSync(join(pack, "icons"))
    writeFileSync(join(pack, "icons", "t3desk-48.png"), "png")
    writeFileSync(join(pack, "icons", "t3desk.svg"), "svg")
    writeFileSync(join(pack, "t3-desk.desktop"), "[Desktop Entry]\nExec=t3desk\nIcon=t3-desk\n")
  }
  assert.equal(spawnSync("tar", ["-czf", join(release, "t3desk.tar.gz"), "-C", join(release, "pack"), APP]).status, 0)
  sums()
}

function sums(programs = ["t3tui", "t3desk"]) {
  const names = ["linux-x64", "linux-arm64", "macos-x64", "macos-arm64"]
  const lines = programs.flatMap((one) => {
    const sum = createHash("sha256").update(readFileSync(join(release, `${one}.tar.gz`))).digest("hex")
    return names.map((name) => `${sum}  ${one}-${name}.tar.gz\n`)
  })
  writeFileSync(join(release, "SHA256SUMS"), lines.join(""))
}

before(async () => {
  if (skip) {
    return
  }
  mkdirSync(release)
  program(release, "2.10.0")
  assert.equal(spawnSync("tar", ["-czf", join(release, "t3tui.tar.gz"), "-C", release, "t3tui"]).status, 0)
  deskOf("2.10.0")
  copyFileSync(join(import.meta.dirname, "..", "install.sh"), join(release, "install.sh"))
  await new Promise((done) => server.listen(0, "127.0.0.1", done))
})
after(() => {
  server.close()
  rmSync(work, { recursive: true, force: true })
})

let count = 0
function folder(version) {
  const dir = join(work, `it's bin ${count++}`)
  mkdirSync(dir)
  if (version !== "") {
    program(dir, version)
  }
  return dir
}
function install(dir, more = {}) {
  return new Promise((done) => {
    const env = { ...process.env, HOME: work, T3TUI_BASE_URL: `http://127.0.0.1:${server.address().port}`, T3TUI_INSTALL: dir, T3TUI_NO_MODIFY_PATH: "1", T3TUI_NO_APP: "1", ...more }
    const child = spawn("sh", [join(import.meta.dirname, "..", "install.sh")], { env })
    let said = ""
    child.stdout.on("data", (chunk) => (said += String(chunk)))
    child.stderr.on("data", (chunk) => (said += String(chunk)))
    child.on("close", (code) => done({ code, said }))
  })
}
const versionIn = (dir) => spawnSync(join(dir, "t3tui"), ["--version"], { encoding: "utf8" }).stdout.trim()
const auto = { T3TUI_AUTO: "1" }

test("many that update by themselves at once leave one whole program, and nothing else", { skip }, async () => {
  const dir = folder("2.9.0")
  const all = await Promise.all(Array.from({ length: 6 }, () => install(dir, auto)))
  assert.deepEqual(all.map((one) => one.code), [0, 0, 0, 0, 0, 0], all.map((one) => one.said).join("\n"))
  assert.equal(versionIn(dir), "2.10.0")
  assert.deepEqual(readdirSync(dir), ["t3tui"])
})

test("it does not put an older version over a newer one, unless a person does", { skip }, async () => {
  const dir = folder("2.11.0")
  assert.equal((await install(dir, auto)).code, 0)
  assert.equal(versionIn(dir), "2.11.0")
  assert.equal((await install(dir)).code, 0)
  assert.equal(versionIn(dir), "2.10.0")
  // Nor where t3tui was uninstalled, and then without a download.
  const none = folder("")
  const had = downloads
  assert.notEqual((await install(none, auto)).code, 0)
  assert.equal(downloads, had)
  assert.deepEqual(readdirSync(none), [])
})

test("it waits for its turn, and not for one that crashed", { skip }, async () => {
  const dir = folder("2.9.0")
  const lock = join(dir, ".t3tui.lock")
  mkdirSync(lock)
  let done = false
  const waits = install(dir, auto).then((one) => {
    done = true
    return one
  })
  await new Promise((resolve) => setTimeout(resolve, 1500))
  assert.equal(done, false)
  assert.equal(versionIn(dir), "2.9.0")
  rmSync(lock, { recursive: true })
  assert.equal((await waits).code, 0)
  assert.equal(versionIn(dir), "2.10.0")
  program(dir, "2.9.0")
  mkdirSync(lock)
  const old = Date.now() / 1000 - 300
  utimesSync(lock, old, old)
  assert.equal((await install(dir)).code, 0)
  assert.equal(versionIn(dir), "2.10.0")
  assert.deepEqual(readdirSync(dir), ["t3tui"])
})

/** A home folder of its own, with a screen, and where T3 Desk goes in it. */
function home() {
  const HOME = join(work, `it's a home 100% ${count++}`)
  const share = join(HOME, ".local", "share")
  const place = mac ? join(HOME, "Applications", APP) : join(share, APP)
  mkdirSync(HOME)
  return { place, share, dir: join(HOME, "bin"), env: { HOME, XDG_DATA_HOME: "", DISPLAY: ":7", WAYLAND_DISPLAY: "", T3TUI_NO_APP: "" } }
}
const says = (file) => spawnSync(file, ["--version"], { encoding: "utf8" }).stdout.trim()

test("it installs both, and again over both", { skip }, async () => {
  const { dir, place, share, env } = home()
  for (const version of ["2.10.0", "2.10.1"]) {
    deskOf(version)
    const { code, said } = await install(dir, env)
    assert.equal(code, 0, said)
    assert.match(said, /Installed t3tui 2\.10\.0 to .*\nInstalled T3 Desk 2\.10\.[01] to /)
    assert.equal(says(join(place, INSIDE)), version)
    assert.deepEqual(readdirSync(dirname(place)).filter((name) => name.startsWith(".")), [], "Something was left behind.")
    if (!mac) {
      const entry = join(share, "applications", "t3-desk.desktop")
      assert.equal(readFileSync(entry, "utf8"), `[Desktop Entry]\nExec=env "${place.replaceAll("%", "%%")}/t3desk"\nIcon=t3-desk\n`)
      assert.equal(readFileSync(join(share, "icons/hicolor/48x48/apps/t3-desk.png"), "utf8"), "png")
      assert.equal(says(join(dir, "t3desk")), version)
    }
  }
})

test("t3tui is installed all the same where T3 Desk cannot be", { skip }, async () => {
  // One that does not run here leaves the one before.
  const one = home()
  deskOf("2.10.0")
  assert.equal((await install(one.dir, one.env)).code, 0)
  deskOf("")
  const over = await install(one.dir, one.env)
  assert.equal(over.code, 0, over.said)
  assert.match(over.said, /No T3 Desk: it does not run here\. libmissing/)
  assert.equal(says(join(one.place, INSIDE)), "2.10.0")
  assert.deepEqual(readdirSync(dirname(one.place)).filter((name) => name.startsWith(".")), [])
  // Something else is there.
  deskOf("2.10.0")
  const two = home()
  mkdirSync(two.place, { recursive: true })
  writeFileSync(join(two.place, "mine"), "")
  const beside = await install(two.dir, two.env)
  assert.equal(beside.code, 0, beside.said)
  assert.match(beside.said, /No T3 Desk: .* is something else/)
  assert.deepEqual(readdirSync(two.place), ["mine"])
  assert.equal(versionIn(two.dir), "2.10.0")
  // A version that did not have it yet.
  sums(["t3tui"])
  renameSync(join(release, "t3desk.tar.gz"), join(release, "away"))
  const three = home()
  const old = await install(three.dir, three.env)
  renameSync(join(release, "away"), join(release, "t3desk.tar.gz"))
  sums()
  assert.equal(old.code, 0, old.said)
  assert.ok(!existsSync(three.place))
})

test("a download that is not what it should be changes nothing", { skip }, async () => {
  const { dir, place, env } = home()
  writeFileSync(join(release, "SHA256SUMS"), readFileSync(join(release, "SHA256SUMS"), "utf8").replace(/^.*(  t3desk-)/gm, `${"0".repeat(64)}$1`))
  const { code, said } = await install(dir, env)
  sums()
  assert.notEqual(code, 0)
  assert.match(said, /t3desk-.* does not match its checksum\. Nothing was installed/)
  assert.ok(!existsSync(dir) && !existsSync(place))
})

test("without a screen, only a T3 Desk that is there is updated", { skip: skip || mac }, async () => {
  const { dir, place, env } = home()
  const none = await install(dir, { ...env, DISPLAY: "" })
  assert.equal(none.code, 0, none.said)
  assert.match(none.said, /No T3 Desk: there is no screen here/)
  assert.ok(!existsSync(place))
  assert.equal((await install(dir, env)).code, 0)
  deskOf("2.10.1")
  program(dir, "2.9.0")
  assert.equal((await install(dir, { ...env, ...auto, DISPLAY: "" })).code, 0)
  assert.equal(says(join(place, INSIDE)), "2.10.1")
  deskOf("2.10.0")
})
