/** Shapes that a comic is drawn with, as SVG paths. */

/** Beams from the middle, every other one left out. */
export function rays(count: number, long = 1400) {
  let path = ""
  for (let i = 0; i < count; i++) {
    const from = (i / count) * Math.PI * 2
    const to = from + Math.PI / count
    path += `M0 0L${(Math.cos(from) * long).toFixed(0)} ${(Math.sin(from) * long).toFixed(0)}L${(Math.cos(to) * long).toFixed(0)} ${(Math.sin(to) * long).toFixed(0)}Z`
  }
  return path
}

/** The star that a loud noise is written on. */
export function burst(points: number, outer: number, inner: number) {
  let path = ""
  for (let i = 0; i < points * 2; i++) {
    const turn = (i / points) * Math.PI
    const far = i % 2 === 1 ? inner : i % 4 === 0 ? outer : outer * 0.86
    path += `${i === 0 ? "M" : "L"}${(Math.cos(turn) * far).toFixed(1)} ${(Math.sin(turn) * far).toFixed(1)}`
  }
  return `${path}Z`
}

export function teeth(x: number, y: number, wide: number, count: number, tall: number) {
  const half = wide / count / 2
  let path = `M${x} ${y}`
  for (let i = 0; i < count; i++) {
    const down = tall * (i % 2 === 1 ? 0.7 : 1)
    path += `l${half} ${down}l${half} ${-down}`
  }
  return `${path}Z`
}

/** What runs down from a letter: where, how far, and how wide. */
export function drip([x = 0, down = 0, wide = 0]: number[]) {
  const half = wide / 2
  const neck = wide * 0.3
  return `M${x - wide} 0C${x - neck} 8 ${x - half} ${down / 2} ${x - half} ${down}A${half} ${wide * 0.62} 0 0 0 ${x + half} ${down}C${x + half} ${down / 2} ${x + neck} 8 ${x + wide} 0Z`
}
