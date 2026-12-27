/** Copy buttons, and the choice between the commands for Windows and those for the rest. */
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
  const copy = target.closest<HTMLElement>("[data-copy]")
  if (!copy) return
  const label = copy.querySelector<HTMLElement>("[data-label]") ?? copy
  const before = (copy.dataset["before"] ??= label.textContent ?? "")
  let said = "Copied"
  try {
    await navigator.clipboard.writeText(copy.dataset["copy"] ?? "")
  } catch {
    said = "Select it"
  }
  label.textContent = said
  setTimeout(() => (label.textContent = before), 1500)
})
