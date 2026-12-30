// Coordinates use table widths and the dining seat's floor anchor.
export const top = { cx: 0, cy: -0.246, rx: 0.47, ry: 0.218 }
export type Plate = { key: string; x: number; y: number; w: number; h: number }
export const plate = (key: string, x: number, y: number, w: number, h: number): Plate => ({ key, x, y, w, h })
export const positions = {
  teaLeft: plate('teaLeft', -0.314, -0.239, 0.118, 0.111),
  teaRight: plate('teaRight', 0.314, -0.239, 0.118, 0.111),
  burner: plate('burner', 0, -0.259, 0.311, 0.203),
  lid: plate('lid', 0, -0.26, 0.432, 0.314),
  pot: plate('pot', 0.002, -0.26, 0.433, 0.239),
  green: plate('green', -0.197, -0.366, 0.145, 0.108),
  drink: plate('drink', 0.192, -0.359, 0.14, 0.123),
  main: plate('main', -0.322, -0.247, 0.199, 0.154),
  snack: plate('snack', 0.322, -0.247, 0.199, 0.154),
  bowlLeft: plate('bowlLeft', -0.195, -0.141, 0.143, 0.106),
  bowlRight: plate('bowlRight', 0.195, -0.141, 0.143, 0.106),
  sauce: plate('sauce', 0, -0.111, 0.119, 0.088),
}
export const dipPlate = (j: number, n: number) =>
  plate('dip' + j, (j - (n - 1) / 2) * 0.085, -0.107, 0.081, 0.069)
export const settle = (v: Plate, amount: number) => ({ ...v, w: v.w * amount, h: v.h * amount })
export function fits(p: Plate) {
  const x = Math.abs(p.x - top.cx) + p.w / 2
  const y = Math.abs(p.y - top.cy) + p.h / 2
  return (x / top.rx) ** 2 + (y / top.ry) ** 2 <= 1
}
