/**
 * Juice.ts
 * 
 * Arcade game-feel "juice" module for Hit-Stop, Screen Shake, Particle Emitters,
 * Floating Score Popups, Combo Multiplier Timer, and Easing Tweens.
 */

export type Color = string
export type Vec2 = { x: number; y: number }

/** Hit-stop: freeze game logic for N frames */
export function hitStop(frames: number, gameLoop?: () => void): Promise<void> {
  return new Promise((resolve) => {
    const interval = setInterval(() => {
      if (gameLoop) gameLoop()
    }, 1000 / 60)
    setTimeout(() => {
      clearInterval(interval)
      resolve()
    }, frames * (1000 / 60))
  })
}

/** Directional screen shake intensity */
export type ShakeIntensity = 'light' | 'medium' | 'heavy'

export class ScreenShake {
  private intensity: ShakeIntensity
  private originalX = 0
  private originalY = 0
  private timer: number | null = null
  private elapsed = 0
  private duration = 200 // ms

  constructor(intensity: ShakeIntensity = 'medium') {
    this.intensity = intensity
    this.reset()
  }

  private reset(): void {
    this.originalX = 0
    this.originalY = 0
    this.elapsed = 0
    if (this.timer) {
      cancelAnimationFrame(this.timer)
      this.timer = null
    }
  }

  /** Start shake on the canvas context */
  start(duration?: number): void {
    this.reset()
    if (duration) this.duration = duration

    const shakeAmounts: Record<ShakeIntensity, number> = {
      light: 4,
      medium: 8,
      heavy: 16,
    }

    const amount = shakeAmounts[this.intensity]
    this.elapsed = 0

    const animate = () => {
      this.elapsed += 16 // approx frame time
      const progress = Math.min(this.elapsed / this.duration, 1)
      const eased = 1 - Math.pow(1 - progress, 3) // ease out cubic

      // Random directional offset that decays
      this.originalX = (Math.random() - 0.5) * amount * eased
      this.originalY = (Math.random() - 0.5) * amount * eased

      if (progress < 1) {
        this.timer = requestAnimationFrame(animate)
      } else {
        this.originalX = 0
        this.originalY = 0
        this.timer = null
      }
    }

    animate()
  }

  getOffset(): Vec2 {
    return { x: this.originalX, y: this.originalY }
  }

  stop(): void {
    if (this.timer) {
      cancelAnimationFrame(this.timer)
      this.timer = null
    }
    this.originalX = 0
    this.originalY = 0
  }
}

/** Particle Emitter: sparks, trails, shockwave rings */
export type Particle = {
  x: number
  y: number
  vx: number
  vy: number
  age: number
  maxAge: number
  color: Color
  size: number
  gravity: number
  drag: number
  alpha: number
}

export class ParticleEmitter {
  private particles: Particle[] = []
  private maxParticles = 400

  /** Emit particles from a position */
  emit(x: number, y: number, count: number, options: {
    color?: Color
    spread?: number // angle spread in radians
    speed?: number
    gravity?: number
    life?: number
    size?: number
    drag?: number
  } = {}): void {
    const color = options.color || '#ff6b6b'
    const spread = options.spread ?? Math.PI * 2
    const speed = options.speed ?? 100
    const gravity = options.gravity ?? 200
    const life = options.life ?? 800
    const baseSize = options.size ?? 3
    const drag = options.drag ?? 0.98

    for (let i = 0; i < count; i++) {
      const angle = (Math.PI * 2 * i) / Math.max(1, count) + (Math.random() - 0.5) * spread
      const velocity = speed * (0.4 + Math.random() * 0.8)

      this.particles.push({
        x,
        y,
        vx: Math.cos(angle) * velocity,
        vy: Math.sin(angle) * velocity - (Math.random() * 30),
        age: 0,
        maxAge: life + Math.random() * 200,
        color,
        size: baseSize * (0.5 + Math.random()),
        gravity,
        drag,
        alpha: 1,
      })

      if (this.particles.length > this.maxParticles) {
        this.particles.shift()
      }
    }
  }

  burst(x: number, y: number, color: Color, count = 18, speed = 220, life = 700): void {
    this.emit(x, y, count, { color, speed, life, gravity: 120, spread: Math.PI * 2, size: 4 })
  }

  update(delta: number): void {
    const dt = delta / 1000 // convert to seconds

    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i]
      p.age += delta

      // Apply gravity
      p.vy += p.gravity * dt
      p.vx *= p.drag
      p.vy *= p.drag

      // Update position
      p.x += p.vx * dt
      p.y += p.vy * dt
      p.alpha = Math.max(0, 1 - p.age / p.maxAge)

      // Remove dead particles
      if (p.age >= p.maxAge || p.x < -100 || p.x > 820 || p.y < -200 || p.y > 1480) {
        this.particles.splice(i, 1)
      }
    }
  }

  draw(ctx: CanvasRenderingContext2D): void {
    for (const p of this.particles) {
      ctx.save()
      ctx.globalAlpha = p.alpha
      ctx.fillStyle = p.color
      ctx.shadowColor = p.color
      ctx.shadowBlur = 8 * p.alpha
      ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size)
      ctx.restore()
    }
  }
}

/** Floating Score Popup */
export type ScorePopup = {
  x: number
  y: number
  value: number | string
  age: number
  maxAge: number
  color: Color
  velocity: Vec2
  size: number
}

export class ScorePopupSystem {
  private popups: ScorePopup[] = []
  private readonly lifecycle = 1200 // ms

  add(x: number, y: number, value: number | string, color: Color = '#ffd700', size = 24): void {
    const angle = -Math.PI / 2 + (Math.random() - 0.5) * 0.6
    const speed = 45 + Math.random() * 35
    const vx = Math.cos(angle) * speed
    const vy = Math.sin(angle) * speed

    this.popups.push({
      x,
      y,
      value,
      age: 0,
      maxAge: this.lifecycle,
      color,
      velocity: { x: vx, y: vy },
      size,
    })
  }

  update(delta: number): void {
    const dt = delta / 1000

    for (let i = this.popups.length - 1; i >= 0; i--) {
      const p = this.popups[i]
      p.age += delta

      // Float upward with decay
      p.y += p.velocity.y * dt
      p.x += p.velocity.x * dt * 0.5

      if (p.age > p.maxAge) {
        this.popups.splice(i, 1)
      }
    }
  }

  draw(ctx: CanvasRenderingContext2D): void {
    for (const p of this.popups) {
      const alpha = Math.max(0, 1 - p.age / p.maxAge)
      ctx.save()
      ctx.globalAlpha = alpha
      ctx.fillStyle = p.color
      ctx.font = `bold ${p.size}px Arial`
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.shadowColor = 'rgba(0,0,0,0.6)'
      ctx.shadowBlur = 6
      ctx.fillText(String(p.value), p.x, p.y)
      ctx.restore()
    }
  }
}

/** Combo Multiplier Timer */
export type ComboState = {
  multiplier: number
  lastHit: number // timestamp of last hit
  isActive: boolean
}

export class ComboSystem {
  private state: ComboState
  private readonly comboTimeout = 1500 // ms between hits to maintain combo

  constructor(initialMultiplier: number = 1) {
    this.state = {
      multiplier: initialMultiplier,
      lastHit: Date.now(),
      isActive: false,
    }
  }

  /** Call when a hit lands */
  hit(): number {
    this.state.multiplier = Math.min(this.state.multiplier + 1, 10)
    this.state.lastHit = Date.now()
    this.state.isActive = true
    return this.state.multiplier
  }

  reset(): void {
    this.state.multiplier = 1
    this.state.isActive = false
  }

  update(now = Date.now()): void {
    if (this.state.isActive && now - this.state.lastHit > this.comboTimeout) {
      this.reset()
    }
  }

  get multiplier(): number {
    return this.state.multiplier
  }

  /** Draw combo on screen */
  draw(ctx: CanvasRenderingContext2D, centerX = 360, y = 80): void {
    if (!this.state.isActive || this.state.multiplier <= 1) return

    const alpha = 0.6 + 0.4 * Math.sin(Date.now() / 100) // pulse
    ctx.save()
    ctx.globalAlpha = alpha
    ctx.fillStyle = `rgba(255, 215, 0, ${alpha})`
    ctx.font = 'bold 32px Arial'
    ctx.textAlign = 'center'
    ctx.shadowColor = 'rgba(255,215,0,0.8)'
    ctx.shadowBlur = 12
    ctx.fillText(`COMBO x${this.state.multiplier}`, centerX, y)
    ctx.restore()
  }
}

/** Easing tweens for smooth animations */
export enum Easing {
  Linear = 'linear',
  EaseInQuad = 'ease-in-quad',
  EaseOutQuad = 'ease-out-quad',
  EaseInOutQuad = 'ease-in-out-quad',
  EaseInCubic = 'ease-in-cubic',
  EaseOutCubic = 'ease-out-cubic',
  EaseOutElastic = 'ease-out-elastic',
}

export function ease(t: number, type: Easing = Easing.EaseOutQuad): number {
  t = Math.max(0, Math.min(1, t))
  switch (type) {
    case Easing.Linear:
      return t
    case Easing.EaseInQuad:
      return t * t
    case Easing.EaseOutQuad:
      return -t * (t - 2)
    case Easing.EaseInOutQuad:
      if (t < 0.5) return 2 * t * t
      return -2 * t * t + 4 * t - 1
    case Easing.EaseInCubic:
      return t * t * t
    case Easing.EaseOutCubic:
      return 1 - Math.pow(1 - t, 3)
    case Easing.EaseOutElastic:
      return t === 0 ? 0 : t === 1 ? 1 : Math.pow(2, -10 * t) * Math.sin((t * t - 1) * (20 / 9) + 90) / 2 + 1
    default:
      return t
  }
}

export function Tween(
  start: number,
  end: number,
  duration: number,
  onUpdate: (value: number) => void,
  easing: Easing = Easing.EaseOutQuad,
  onComplete?: () => void
): () => void {
  let startTime: number | null = null

  const animate = (timestamp: number) => {
    if (!startTime) startTime = timestamp
    const elapsed = timestamp - startTime
    const progress = Math.min(elapsed / duration, 1)
    const eased = ease(progress, easing)
    const value = start + (end - start) * eased

    onUpdate(value)

    if (progress < 1) {
      requestAnimationFrame(animate)
    } else {
      onUpdate(end)
      if (onComplete) onComplete()
    }
  }

  requestAnimationFrame(animate)
  return () => cancelAnimationFrame(0) // no-op return, animation runs
}
