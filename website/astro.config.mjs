import { defineConfig } from "astro/config"
import { CHOSEN, DESIGNS } from "./designs.mjs"
import { HOST } from "./scripts/branch.mjs"

const host = process.env.SITE_HOST ?? "localhost"

/** Each design is a page of its own. The site itself has only the one that was chosen. */
const designs = {
  name: "designs",
  hooks: {
    "astro:config:setup": ({ injectRoute }) => {
      injectRoute({ pattern: "/", entrypoint: `./src/designs/${CHOSEN}.astro` })
      if (host === HOST) return
      for (const { id } of DESIGNS) injectRoute({ pattern: `/${id}`, entrypoint: `./src/designs/${id}.astro` })
    },
  },
}

// One HTML file for each page, with its styles in it.
export default defineConfig({
  site: `https://${host}`,
  integrations: [designs],
  build: { inlineStylesheets: "always" },
  devToolbar: { enabled: false },
})
