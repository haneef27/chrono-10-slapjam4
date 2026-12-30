/**
 * Input.ts
 * 
 * Zero-latency touch input for 720×1280 portrait games.
 * Supports: pointerdown, pointermove, pointerup, swipe & tap gestures.
 * preventDefault() ensures mobile browsers never scroll or bounce during play.
 */

import { Viewport } from './Viewport'

export type Tap = { x: number; y: number; duration: number }
export type Swipe = { direction: 'up' | 'down' | 'left' | 'right'; strength: number; duration: number }
export type InputEvent = Tap | Swipe

export class Input {
  private viewport: Viewport
  private canvas: HTMLCanvasElement

  // State tracking
  private pointers = new Map<number, { startX: number; startY: number; startTime: number }>()
  private tapThreshold = 30 // pixels
  private tapMaxDuration = 500 // ms
  private swipeMinDistance = 50 // pixels
  private swipeMinDuration = 100 // ms
  private swipeMaxDuration = 500 // ms

  onTap?: (tap: Tap) => void
  onSwipe?: (swipe: Swipe) => void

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
      startTime,
    })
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

    // Check for swipe
    if (duration > this.swipeMinDuration && duration < this.swipeMaxDuration) {
      if (distance >= this.swipeMinDistance) {
        const direction = this.getDirection(dx, dy)
        this.pointers.delete(pointerId)
        this.onSwipe?.({ direction, strength: distance, duration })
        return
      }
    }

    // Update record position for potential tap detection
    record.startX = logical.x
    record.startY = logical.y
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
        this.onTap?.({ x: logical.x, y: logical.y, duration: Math.round(duration) })
      }
    }

    this.pointers.delete(pointerId)
  }

  private onPointerCancel(e: PointerEvent): void {
    e.preventDefault()
    this.pointers.delete(e.pointerId)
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
  }
}