/** What every design does: the system's own commands, copying them, and the video. */
const root = document.documentElement

function choose(system: string) {
  root.dataset["os"] = system
  for (const button of document.querySelectorAll<HTMLElement>("[data-os-pick]")) {
    button.setAttribute("aria-pressed", String(button.dataset["osPick"] === system))
  }
}
choose(/Windows/.test(navigator.userAgent) ? "windows" : "unix")

document.addEventListener("click", async (event) => {
  const target = event.target as Element
  const pick = target.closest<HTMLElement>("[data-os-pick]")
  if (pick) choose(pick.dataset["osPick"] ?? "unix")
  // All of the line copies, and not only its button.
  const line = target.closest<HTMLElement>("[data-copy]")
  const label = line?.querySelector<HTMLElement>("[data-label]")
  if (!line || !label) return
  let said = "Copied"
  try {
    await navigator.clipboard.writeText(line.dataset["copy"] ?? "")
  } catch {
    // Some blockers stop this, as scams copy commands too. A click has selected all of it by then.
    said = "Press ctrl+c"
  }
  label.textContent = said
  setTimeout(() => (label.textContent = "Copy"), 1500)
})

// Safari plays a video only from a server that sends parts of a file, and Cloudflare's static files
// come whole. So the page gets the file itself, once it is near, and plays it from memory.
const near = new IntersectionObserver(
  async (entries) => {
    for (const { isIntersecting, target } of entries) {
      if (!isIntersecting) continue
      near.unobserve(target)
      const video = target as HTMLVideoElement
      const plays = video.canPlayType('video/mp4; codecs="av01.0.12M.08"') === "probably"
      const file = await fetch((plays ? video.dataset["av1"] : video.dataset["h264"]) ?? "")
      if (!file.ok) continue
      video.src = URL.createObjectURL(await file.blob())
      if (matchMedia("(prefers-reduced-motion: reduce)").matches) video.controls = true
      else video.play().catch(() => (video.controls = true))
    }
  },
  { rootMargin: "300px" },
)
for (const video of document.querySelectorAll(".demo")) near.observe(video)
