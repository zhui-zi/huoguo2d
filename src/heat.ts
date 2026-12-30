import H from './heat.json' with { type: 'json' }
export { H }
// Each pass crosses the target at constant speed.
export const passes = [
  { edge: 0.27, travel: 2400 },
  { edge: 0.305, travel: 2100 },
  { edge: 0.34, travel: 1800 },
]
export const heatLimit = (pace: number) => passes[pace].travel * 3
export const heatPos = (ms: number, pace: number) => {
  const cycle = (Math.max(0, ms) / passes[pace].travel) % 2
  return cycle > 1 ? 2 - cycle : cycle
}
export const inZone = (position: number, pace: number) =>
  position >= passes[pace].edge && position <= 1 - passes[pace].edge
