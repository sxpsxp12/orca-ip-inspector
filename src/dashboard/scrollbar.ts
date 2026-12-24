// Keep native scrolling for wheel, trackpad and keyboard. The rail only paints
// and drags the thumb, so macOS's always-show setting cannot add a second bar.
export function mountScrollbar(viewport: HTMLElement, content: HTMLElement, rail: HTMLElement, thumb: HTMLElement) {
  let maximum = 0
  let travel = 0
  let drag: { id: number; y: number; scroll: number } | undefined

  function position() {
    const offset = maximum ? travel * Math.max(0, Math.min(1, viewport.scrollTop / maximum)) : 0
    thumb.style.transform = `translateY(${offset}px)`
  }

  function measure() {
    const visible = viewport.clientHeight
    const total = viewport.scrollHeight
    maximum = total - visible
    rail.hidden = maximum <= 0 || visible <= 10
    if (rail.hidden) return
    const height = rail.clientHeight
    const length = Math.min(height, Math.max(28, Math.round(height * visible / total)))
    travel = height - length
    thumb.style.height = length + 'px'
    position()
  }

  const observer = new ResizeObserver(measure)
  observer.observe(viewport)
  observer.observe(content)
  viewport.addEventListener('scroll', position, { passive: true })
  thumb.addEventListener('pointerdown', event => {
    if (event.button !== 0 || !event.isPrimary || rail.hidden || travel <= 0) return
    event.preventDefault()
    thumb.setPointerCapture(event.pointerId)
    drag = { id: event.pointerId, y: event.clientY, scroll: viewport.scrollTop }
    thumb.classList.add('is-dragging')
  })
  thumb.addEventListener('pointermove', event => {
    if (drag?.id !== event.pointerId || travel <= 0) return
    viewport.scrollTop = drag.scroll + (event.clientY - drag.y) * maximum / travel
  })
  thumb.addEventListener('lostpointercapture', () => {
    drag = undefined
    thumb.classList.remove('is-dragging')
  })
  thumb.addEventListener('wheel', event => {
    event.preventDefault()
    const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? viewport.clientHeight : 1
    viewport.scrollTop += event.deltaY * unit
  }, { passive: false })
}
