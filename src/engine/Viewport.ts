/**
 * Viewport.ts
 * 
 * Crisp 720x1280 logical coordinate scaling with devicePixelRatio sharpness.
 * Responsive fit: scales to window while preserving aspect ratio.
 * Letterbox/pillarbox dark framing on desktop browsers.
 * Maps physical device pixels to logical 720x1280 coordinates.
 * Prevents mobile browser scroll/bounce during play.
 */

export type LogicalCoord = { x: number; y: number }

const LOGICAL_WIDTH = 720
const LOGICAL_HEIGHT = 1280

export class Viewport {
  private canvas: HTMLCanvasElement
  private ctx: CanvasRenderingContext2D
  private dpr: number
  private offsetX = 0
  private offsetY = 0
  private displayScale = 1

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas
    this.ctx = canvas.getContext('2d')!
    this.dpr = Math.min(window.devicePixelRatio || 1, 2)

    canvas.width = LOGICAL_WIDTH * this.dpr
    canvas.height = LOGICAL_HEIGHT * this.dpr
    this.centerCanvas()
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0)
    this.ctx.fillStyle = '#07090F'
    this.ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT)
    this.setupTouchPrevention()

    window.addEventListener('resize', () => this.centerCanvas())
    window.addEventListener('orientationchange', () => setTimeout(() => this.centerCanvas(), 100))
  }

  private centerCanvas() {
    const pageWidth = window.innerWidth
    const pageHeight = window.innerHeight
    this.displayScale = Math.min(pageWidth / LOGICAL_WIDTH, pageHeight / LOGICAL_HEIGHT)
    const displayW = LOGICAL_WIDTH * this.displayScale
    const displayH = LOGICAL_HEIGHT * this.displayScale
    this.offsetX = (pageWidth - displayW) / 2
    this.offsetY = (pageHeight - displayH) / 2
    this.canvas.style.position = 'absolute'
    this.canvas.style.left = `${this.offsetX}px`
    this.canvas.style.top = `${this.offsetY}px`
    this.canvas.style.width = `${displayW}px`
    this.canvas.style.height = `${displayH}px`
    this.canvas.style.transform = ''
  }

  physicalToLogical(px: number, py: number): LogicalCoord {
    const logicalX = (px - this.offsetX) / this.displayScale
    const logicalY = (py - this.offsetY) / this.displayScale
    return { x: Math.max(0, Math.min(LOGICAL_WIDTH, logicalX)), y: Math.max(0, Math.min(LOGICAL_HEIGHT, logicalY)) }
  }

  drawLetterbox(): void {
    this.ctx.fillStyle = '#07090F'
    this.ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT)
  }

  getContext(): CanvasRenderingContext2D { return this.ctx }
  get width(): number { return LOGICAL_WIDTH }
  get height(): number { return LOGICAL_HEIGHT }

  private setupTouchPrevention(): void {
    const opts = { passive: false } as AddEventListenerOptions
    this.canvas.addEventListener('touchstart', (e) => { e.preventDefault() }, opts)
    this.canvas.addEventListener('touchmove', (e) => { e.preventDefault() }, opts)
    this.canvas.addEventListener('touchend', (e) => { e.preventDefault() }, opts)
    this.canvas.addEventListener('touchcancel', (e) => { e.preventDefault() }, opts)
    document.addEventListener('touchmove', (e) => { e.preventDefault() }, opts)
  }
}
