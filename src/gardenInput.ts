type Stroke = {
  id: number
  source: HTMLButtonElement
  command: string
  x: number
  y: number
  dragging: boolean
}

// A stroke keeps its starting action even when beds change state under it.
export function gardenInput(modal: HTMLElement, trigger: (command: string) => void) {
  let stroke: Stroke | undefined
  let suppressClick = false
  const cursor = document.createElement('i')
  const stop = () => {
    stroke = undefined
    cursor.remove()
  }
  modal.addEventListener('pointerdown', (e) => {
    if (!e.isPrimary || e.button !== 0) return
    stop()
    suppressClick = false
    const source = (e.target as Element).closest<HTMLButtonElement>('.garden .seed, .garden .bedAction')
    if (!source || source.disabled || source.classList.contains('locked')) return
    stroke = {
      id: e.pointerId,
      source,
      command: source.dataset.a!,
      x: e.clientX,
      y: e.clientY,
      dragging: false,
    }
    source.setPointerCapture(e.pointerId)
  })
  const move = (e: PointerEvent) => {
    const s = stroke
    if (!s || s.id !== e.pointerId) return
    if (!s.source.isConnected) return stop()
    const dx = e.clientX - s.x,
      dy = e.clientY - s.y
    const distance = Math.hypot(dx, dy)
    const seed = s.command.startsWith('crop:')
    const action = seed ? 'plant' : s.command.split(':')[0]
    if (!s.dragging) {
      if (distance < 8) return
      suppressClick = s.dragging = true
      if (e.type === 'pointermove') modal.setPointerCapture(e.pointerId)
      trigger(s.command)
      cursor.className =
        'heldTool gardenTool ' +
        (action === 'plant'
          ? 'seedsBag'
          : action === 'water'
            ? 'can'
            : action === 'fertilize'
              ? 'fertilizer'
              : 'basket')
      document.body.appendChild(cursor)
    }
    cursor.style.transform = `translate(${e.clientX}px, ${e.clientY}px)`
    // Sample the segment so fast swipes do not skip a bed between pointer events.
    const steps = Math.ceil(distance / 24)
    for (let i = 1; i <= steps; i++) {
      const hit = document
        .elementFromPoint(s.x + (dx * i) / steps, s.y + (dy * i) / steps)
        ?.closest<HTMLButtonElement>('.bedAction:enabled')
      if (hit?.dataset.a?.startsWith(action + ':')) trigger(hit.dataset.a)
    }
    s.x = e.clientX
    s.y = e.clientY
  }
  modal.addEventListener('pointermove', move)
  modal.addEventListener('pointerup', (e) => {
    if (stroke?.id !== e.pointerId) return
    move(e)
    // Touch browsers can omit the synthetic click immediately after a swipe.
    if (e.pointerType === 'touch' && stroke && !stroke.dragging) {
      suppressClick = true
      if (!stroke.source.disabled) trigger(stroke.source.dataset.a!)
    }
    stop()
  })
  modal.addEventListener('pointercancel', (e) => {
    if (stroke?.id === e.pointerId) stop()
  })
  modal.addEventListener('lostpointercapture', (e) => {
    if (e.target === modal && stroke?.id === e.pointerId) stop()
  })
  window.addEventListener('blur', stop)
  window.addEventListener('resize', stop)
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') stop()
  })
  modal.addEventListener(
    'click',
    (e) => {
      if (suppressClick && e.detail) {
        e.stopPropagation()
        suppressClick = false
      }
    },
    true,
  )
}
