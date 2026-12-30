/**
 * Viewport.ts
 * 
 * Crisp 720×1280 logical coordinate scaling with devicePixelRatio sharpness.
 * Letterbox/pillarbox dark framing on desktop browsers.
 * Maps physical device pixels to logical 720×1280 coordinates.
 * prevents mobile browser scroll/bounce during play.
 */

export type LogicalCoord = { x: number; y: number }
export type PhysicalCoord = { x: number; y: number }

const LOGICAL_WIDTH = 720
const LOGICAL_HEIGHT = 1280

export class Viewport {
  private canvas: HTMLCanvasElement
  private ctx: CanvasRenderingContext2D
  private dpr: number
  private offsetX = 0
  private offsetY = 0

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas
    this.ctx = canvas.getContext('2d')!
    this.dpr = Math.min(window.devicePixelRatio, 2) // cap at 2 for crispness

    // Set canvas pixel dimensions
    canvas.width = LOGICAL_WIDTH * this.dpr
    canvas.height = LOGICAL_HEIGHT * this.dpr
    canvas.style.width = `${LOGICAL_WIDTH}px`
    canvas.style.height = `${LOGICAL_HEIGHT}px`

    // Center canvas on page
    this.centerCanvas()

    // Setup logical coordinate system (inverse dpr scaling)
    this.ctx.scale(this.dpr, this.dpr)

    // Letterbox background color
    this.ctx.fillStyle = '#0a0a0f'
    this.ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT)

    // Touch preventDefault setup
    this.setupTouchPrevention()

    // Handle resize
    window.addEventListener('resize', () => this.centerCanvas())
    window.addEventListener('orientationchange', () => {
      setTimeout(() => this.centerCanvas(), 100)
    })
  }

  private centerCanvas() {
    const pageWidth = window.innerWidth
    const pageHeight = window.innerHeight
    this.offsetX = (pageWidth - LOGICAL_WIDTH) / 2
    this.offsetY = (pageHeight - LOGICAL_HEIGHT) / 2
    this.canvas.style.transform = `translate(${this.offsetX}px, ${this.offsetY}px)`
  }

  /** Convert physical mouse/touch coordinates to logical 720×1280 coords */
  physicalToLogical(px: number, py: number): LogicalCoord {
    // Account for canvas offset (letterbox centering)
    const logicalX = (px - this.offsetX) / this.dpr
    const logicalY = (py - this.offsetY) / this.dpr
    return { x: Math.max(0, Math.min(LOGICAL_WIDTH, logicalX)),
             y: Math.max(0, Math.min(LOGICAL_HEIGHT, logicalY)) }
  }

  /** Draw letterbox framing (dark borders on non-portrait displays) */
  drawLetterbox(): void {
    // Already filled on constructor, but can be redrawn if needed
    this.ctx.fillStyle = '#0a0a0f'
    this.ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT)
  }

  getContext(): CanvasRenderingContext2D {
    return this.ctx
  }

  /** Prevent mobile scroll/bounce during play */
  private setupTouchPrevention(): void {
    this.canvas.addEventListener('touchstart', (e) => {
      e.preventDefault()
    }, { passive: false })
    this.canvas.addEventListener('touchmove', (e) => {
      e.preventDefault()
    }, { passive: false })
    this.canvas.addEventListener('touchend', (e) => {
      e.preventDefault()
    }, { passive: false })
    this.canvas.addEventListener('touchcancel', (e) => {
      e.preventDefault()
    }, { passive: false })
  }
}