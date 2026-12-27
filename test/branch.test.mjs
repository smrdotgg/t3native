import assert from "node:assert/strict"
import { test } from "node:test"
import { alias, hostOf, stageOf } from "../website/scripts/branch.mjs"

test("main is the site itself", () => {
  assert.equal(hostOf("main"), "t3native.smr.gg")
  assert.equal(stageOf("main"), "production")
})

test("a branch has its alias and a hyphen before the name", () => {
  assert.equal(hostOf("t3native"), "t3native-t3native.smr.gg")
  assert.equal(hostOf("feature/New_Thing"), "feature-new-thing-t3native.smr.gg")
  assert.equal(alias("--fix..the  bug--"), "fix-the-bug")
})

test("every host is one that DNS takes", () => {
  for (const branch of ["a".repeat(200), `${"a".repeat(53)}/b`, "日本語", "-", "dependabot/npm_and_yarn/website/astro-7.5.4"]) {
    assert.match(hostOf(branch).split(".")[0], /^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/)
    assert.equal(hostOf(branch), hostOf(branch))
  }
})

test("no branch takes the place of the site", () => {
  for (const branch of ["production", "Main", "main-", "PRODUCTION"]) {
    assert.notEqual(stageOf(branch), "production")
    assert.notEqual(hostOf(branch), "t3native.smr.gg")
  }
})
