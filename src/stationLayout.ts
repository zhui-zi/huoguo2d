// All touch targets and artwork share a 1536 x 1024 coordinate system.
export const boardLeft = 370
export const boardWidth = 796
export const cutX = (i: number, count: number) => boardLeft + (boardWidth * (i + 1)) / (count + 1)
export const plates = [
  [
    [755, 382],
    [546, 592],
    [968, 592],
  ],
  [
    [457, 511],
    [755, 511],
    [1053, 511],
  ],
  [
    [482, 438],
    [756, 601],
    [1030, 438],
  ],
]
export const glass = { x: 766, top: 198, bottom: 781 }
export const liquidY = (level: number) => glass.bottom - ((glass.bottom - glass.top) * level) / 100
