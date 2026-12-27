/** Contour lines of made-up land, as SVG paths. */
export interface Hill {
  x: number
  y: number
  height: number
  wide: number
  tall?: number
  turn?: number
}

/** How high the land is: hills on the bottom of a sea, with a coast that is not smooth. */
export function land(hills: Hill[]) {
  return (x: number, y: number) => {
    let sum = -1.15
    for (const { x: cx, y: cy, height, wide, tall = wide, turn = 0 } of hills) {
      const dx = x - cx
      const dy = y - cy
      const u = (dx * Math.cos(turn) + dy * Math.sin(turn)) / wide
      const v = (dy * Math.cos(turn) - dx * Math.sin(turn)) / tall
      sum += height * Math.exp(-(u * u + v * v))
    }
    const rough = Math.sin(x / 31 + Math.sin(y / 47) * 2) * Math.cos(y / 37 + Math.cos(x / 59)) * 0.16 + Math.sin(x / 13 + y / 17) * 0.05
    return sum + rough
  }
}

/** The closed lines around everything above a level, by marching squares. */
export function contour(height: (x: number, y: number) => number, level: number, width: number, tall: number, step = 8) {
  const columns = Math.ceil(width / step) + 3
  const rows = Math.ceil(tall / step) + 3
  const at = (i: number, j: number) => (i <= 0 || j <= 0 || i >= columns - 1 || j >= rows - 1 ? level - 1 : height((i - 1) * step, (j - 1) * step))
  const grid = Array.from({ length: rows }, (_, j) => Array.from({ length: columns }, (_, i) => at(i, j) - level))
  const next = new Map<string, { to: string; x: number; y: number }>()
  const point = (i: number, j: number, k: number, l: number) => {
    const a = grid[j]![i]!
    const b = grid[l]![k]!
    const share = a / (a - b)
    return { key: i < k || j < l ? `${i},${j},${k},${l}` : `${k},${l},${i},${j}`, x: (i - 1 + (k - i) * share) * step, y: (j - 1 + (l - j) * share) * step }
  }
  for (let j = 0; j < rows - 1; j++) {
    for (let i = 0; i < columns - 1; i++) {
      const corners = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]] as const
      const up = corners.map(([a, b]) => grid[b]![a]! > 0)
      const leaves: ReturnType<typeof point>[] = []
      const enters: ReturnType<typeof point>[] = []
      for (let side = 0; side < 4; side++) {
        const to = (side + 1) % 4
        if (up[side] === up[to]) continue
        const [a, b] = corners[side]!
        const [c, d] = corners[to]!
        ;(up[side] ? leaves : enters).push(point(a, b, c, d))
      }
      // The land is always at the same hand, so the pieces join from end to end.
      leaves.forEach((from, n) => {
        const to = enters[(n + (leaves.length > 1 ? 1 : 0)) % enters.length]!
        next.set(from.key, { to: to.key, x: from.x, y: from.y })
      })
    }
  }
  let path = ""
  while (next.size > 0) {
    let [key] = next.keys() as Iterable<string> as [string]
    const line: string[] = []
    for (;;) {
      const piece = next.get(key)
      if (!piece) break
      next.delete(key)
      line.push(`${piece.x.toFixed(1)} ${piece.y.toFixed(1)}`)
      key = piece.to
    }
    if (line.length > 5) path += `M${line.join("L")}Z`
  }
  return path
}
