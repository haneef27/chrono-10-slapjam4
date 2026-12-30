/**
 * Input.ts
 * 
 * Zero-latency touch + mouse input for 720x1280 portrait games.
 * Supports: pointerdown, pointermove, pointerup, swipe & tap gestures, drag tracking.
 * preventDefault() ensures mobile browsers never scroll or bounce during play.
 */

import { Viewport } from './Viewport'

export type Tap = { x: number; y: number; duration: number }
export type Swipe = { direction: 'up' | 'down' | 'left' | 'right'; strength: number; duration: number }
export type DragState = { x: number; y: number; dx: number; dy: number; active: boolean }
export type InputEvent = Tap | Swipe

export class Input {
  private viewport: Viewport
  private canvas: HTMLCanvasElement

  // State tracking
  private pointers = new Map<number, { startX: number; startY: number; startTime: number; lastX: number; lastY: number }>()
  private tapThreshold = 30 // pixels
  private tapMaxDuration = 500 // ms
  private swipeMinDistance = 50 // pixels
  private swipeMinDuration = 100 // ms
  private swipeMaxDuration = 500 // ms
  private lastTapTime = 0
  private lastTapX = 0
  private lastTapY = 0
  private doubleTapWindow = 280

  public drag: DragState = { x: 360, y: 980, dx: 0, dy: 0, active: false }

  onTap?: (tap: Tap) => void
  onDoubleTap?: (tap: Tap) => void
  onSwipe?: (swipe: Swipe) => void
  onDrag?: (drag: DragState) => void

  constructor(canvas: HTMLCanvasElement, viewport: Viewport) {
    this.canvas = canvas
    this.viewport = viewport

    // Pointer events for modern browsers (including IE 11 fallback)
    this.canvas.setAttribute('pointer-events', 'auto')

    this.canvas.addEventListener('pointerdown', (e) => this.onPointerDown(e), false)
    this.canvas.addEventListener('pointermove', (e) => this.onPointerMove(e), false)
    this.canvas.addEventListener('pointerup', (e) => this.onPointerUp(e), false)
    this.canvas.addEventListener('pointercancel', (e) => this.onPointerCancel(e), false)

    // Also prevent default on the canvas for any pointer events
    this.canvas.addEventListener('pointerdown', (e) => e.preventDefault(), { passive: false })
  }

  private onPointerDown(e: PointerEvent): void {
    // Only track primary pointer
    if (e.isPrimary === false && e.button !== 0) return

    e.preventDefault()

    const { x, y } = e
    const logical = this.viewport.physicalToLogical(x, y)
    const startTime = performance.now()

    this.pointers.set(e.pointerId, {
      startX: logical.x,
      startY: logical.y,
      lastX: logical.x,
      lastY: logical.y,
      startTime,
    })
    this.drag.active = true
    this.drag.x = logical.x
    this.drag.y = logical.y
    this.drag.dx = 0
    this.drag.dy = 0
    this.onDrag?.({ ...this.drag })
  }

  private onPointerMove(e: PointerEvent): void {
    if (e.isPrimary === false && e.button !== 0) return
    e.preventDefault()

    const pointerId = e.pointerId
    const record = this.pointers.get(pointerId)
    if (!record) return

    const { x, y } = e
    const logical = this.viewport.physicalToLogical(x, y)
    const currentTime = performance.now()
    const duration = currentTime - record.startTime

    // Calculate delta from start
    const dx = logical.x - record.startX
    const dy = logical.y - record.startY
    const distance = Math.hypot(dx, dy)

    // Drag update (continuous)
    this.drag.active = true
    this.drag.x = logical.x
    this.drag.y = logical.y
    this.drag.dx = logical.x - record.lastX
    this.drag.dy = logical.y - record.lastY
    record.lastX = logical.x
    record.lastY = logical.y
    this.onDrag?.({ ...this.drag })

    // Check for swipe (only if still moving quickly and far enough from start)
    if (duration > this.swipeMinDuration && duration < this.swipeMaxDuration) {
      if (distance >= this.swipeMinDistance) {
        const direction = this.getDirection(dx, dy)
        // Don't delete pointer; allow drag to continue, but emit swipe once
        // Mark by resetting start to avoid repeated swipe spam
        record.startX = logical.x
        record.startY = logical.y
        this.onSwipe?.({ direction, strength: distance, duration })
        return
      }
    }
  }

  private onPointerUp(e: PointerEvent): void {
    if (e.isPrimary === false && e.button !== 0) return
    e.preventDefault()

    const pointerId = e.pointerId
    const record = this.pointers.get(pointerId)
    if (!record) return

    const currentTime = performance.now()
    const duration = currentTime - record.startTime
    const { x, y } = e
    const logical = this.viewport.physicalToLogical(x, y)

    // Check for tap (short duration, small distance)
    if (duration <= this.tapMaxDuration) {
      const distFromStart = Math.hypot(logical.x - record.startX, logical.y - record.startY)
      if (distFromStart <= this.tapThreshold) {
        const tap = { x: logical.x, y: logical.y, duration: Math.round(duration) }
        const sinceLast = currentTime - this.lastTapTime
        const nearLast = Math.hypot(logical.x - this.lastTapX, logical.y - this.lastTapY) < 60
        if (sinceLast < this.doubleTapWindow && nearLast) {
          this.onDoubleTap?.(tap)
          this.lastTapTime = 0
        } else {
          this.onTap?.(tap)
          this.lastTapTime = currentTime
          this.lastTapX = logical.x
          this.lastTapY = logical.y
        }
      }
    }

    this.pointers.delete(pointerId)
    if (this.pointers.size === 0) {
      this.drag.active = false
      this.drag.dx = 0
      this.drag.dy = 0
      this.onDrag?.({ ...this.drag })
    }
  }

  private onPointerCancel(e: PointerEvent): void {
    e.preventDefault()
    this.pointers.delete(e.pointerId)
    if (this.pointers.size === 0) {
      this.drag.active = false
      this.drag.dx = 0
      this.drag.dy = 0
    }
  }

  private getDirection(dx: number, dy: number): 'up' | 'down' | 'left' | 'right' {
    const absDx = Math.abs(dx)
    const absDy = Math.abs(dy)

    if (absDx > absDy) {
      return dx > 0 ? 'right' : 'left'
    }
    return dy > 0 ? 'down' : 'up'
  }

  /** Clear all input state */
  clear(): void {
    this.pointers.clear()
    this.drag.active = false
  }
}
