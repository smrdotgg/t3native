import { defineConfig } from "astro/config"

// One HTML file for each side, with its styles in it. `gui.html`, so that `/gui` is its address as it is.
export default defineConfig({
  site: `https://${process.env.SITE_HOST ?? "localhost"}`,
  build: { inlineStylesheets: "always", format: "file" },
  devToolbar: { enabled: false },
})
