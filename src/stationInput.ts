function inside(station: string | undefined, x: number, y: number) {
  if (station === 'board') return x > 186 && x < 1348 && y > 215 && y < 781
  if (station === 'griddle') return Math.hypot((x - 754) / 602, (y - 448) / 290) <= 1
  if (station === 'dimsum') return Math.hypot((x - 756) / 624, (y - 520) / 326) <= 1
  if (station === 'drinks') return Math.abs(x - 766) < 276 && y > 88 && y < 885
  return Math.hypot((x - 746) / 565, (y - 417) / 265) <= 1
}
type Drag = {
  id: number
  source: HTMLElement
  x: number
  y: number
  cursor?: HTMLElement
  moved: boolean
  angle?: number
  arc: number
}

export function stationInput(root: HTMLElement, trigger: (a: string) => void) {
  let drag: Drag | undefined
  let suppress = false
  function cancel() {
    drag?.cursor?.remove()
    drag = undefined
  }
  function angle(e: PointerEvent, node: HTMLElement) {
    const rect = node.getBoundingClientRect()
    const x = e.clientX - rect.left - rect.width / 2,
      y = e.clientY - rect.top - rect.height / 2
    return Math.hypot(x, y) > 9 ? Math.atan2(y, x) : undefined
  }
  root.addEventListener('pointerdown', (e) => {
    if (!e.isPrimary || e.button !== 0) return
    cancel()
    suppress = false
    const node = e.target as Element
    const source =
      node.closest<HTMLElement>('.raw,.plateSample,.cutHere,.flipHit,.stirHit') ??
      (e.pointerType === 'touch' ? node.closest<HTMLElement>('[data-a="savePot"]') : null)
    if (!source) return
    drag = { id: e.pointerId, source, x: e.clientX, y: e.clientY, moved: false, arc: 0 }
    if (source.matches('.stirHit')) drag.angle = angle(e, source)
    source.setPointerCapture(e.pointerId)
  })
  root.addEventListener('pointermove', (e) => {
    if (!drag || e.pointerId !== drag.id) return
    const { source } = drag
    if (!drag.moved && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) > 8) {
      suppress = drag.moved = true
      const item = source.querySelector<HTMLElement>('.ingredientIcon,.food')
      if (item) {
        const cursor = item.cloneNode() as HTMLElement
        cursor.classList.add('heldIngredient')
        if (cursor.classList.contains('garnish'))
          cursor.style.backgroundImage = getComputedStyle(item).backgroundImage
        document.body.append(cursor)
        drag.cursor = cursor
      }
    }
    if (drag.cursor) drag.cursor.style.transform = `translate(${e.clientX}px,${e.clientY}px)`
    if (!drag.moved || !source.matches('.stirHit')) return
    const now = angle(e, source)
    if (drag.angle !== undefined && now !== undefined) {
      const a = now - drag.angle
      drag.arc += Math.atan2(Math.sin(a), Math.cos(a))
    }
    drag.angle = now
    if (Math.abs(drag.arc) >= Math.PI * 0.96) {
      drag.arc = 0
      trigger('stir')
    }
  })
  root.addEventListener('pointerup', (e) => {
    if (!drag || e.pointerId !== drag.id) return
    const { source, moved, x, y } = drag
    const dx = e.clientX - x,
      dy = e.clientY - y
    cancel()
    if (!source.isConnected) return
    let command = source.dataset.a
    // A swipe that removes its target can swallow the next synthesized click.
    if (command === 'savePot') {
      suppress = true
      if (
        !moved &&
        Math.hypot(dx, dy) <= 8 &&
        source.contains(document.elementFromPoint(e.clientX, e.clientY))
      )
        trigger(command)
      return
    }
    if (!moved) {
      if (e.pointerType !== 'touch') return
    } else if (source.matches('.raw')) {
      const surface = root.querySelector('.broth')?.getBoundingClientRect()
      const station = root.querySelector<HTMLElement>('.kitchen')?.dataset.station
      if (
        !surface ||
        source.getAttribute('aria-pressed') === 'true' ||
        !inside(
          station,
          ((e.clientX - surface.left) * 1536) / surface.width,
          ((e.clientY - surface.top) * 1024) / surface.height,
        )
      )
        return
    } else if (source.matches('.plateSample')) {
      command = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>('.plateHere')?.dataset.a
    } else if (source.matches('.cutHere')) {
      if (dy < 12 || Math.abs(dx) > dy) return
    } else if (source.matches('.flipHit')) {
      if (dy > -12 || Math.abs(dx) > -dy) return
    } else return
    if (command) {
      suppress = true
      trigger(command)
    }
  })
  for (const event of ['pointercancel', 'lostpointercapture']) root.addEventListener(event, cancel)
  for (const event of ['resize', 'blur', 'pagehide']) window.addEventListener(event, cancel)
  document.addEventListener('visibilitychange', cancel)
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') cancel()
  })
  root.addEventListener(
    'click',
    (e) => {
      if (suppress && e.detail) {
        e.stopPropagation()
        suppress = false
      }
    },
    true,
  )
}
