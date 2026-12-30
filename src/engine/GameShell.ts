/**
 * GameShell.ts
 * CHRONO-10: 720x1280 mobile-portrait game for Slapjam #4.
 * Theme: Every 10 seconds, reality shifts.
 */

import { Viewport } from './Viewport'
import { Input } from './Input'
import { ScreenShake, ParticleEmitter, ScorePopupSystem } from './Juice'
import { SoundEngine } from './SoundEngine'

type GameState = 'title' | 'playing' | 'gameOver'
type ShiftKind = 'gravity' | 'mirror' | 'hyper' | 'twin' | 'eclipse'

interface Gate {
  y: number
  baseGapX: number
  gapX: number
  gapW: number
  phase: number
  slideSpeed: number
  slideAmp: number
  rot: number
  spin: number
  twin: boolean
  passed: boolean
  grazed: boolean
}

interface Shard {
  x: number
  y: number
  r: number
  phase: number
  alive: boolean
}

interface TrailPoint { x: number; y: number; a: number }

const W = 720
const H = 1280
const CYCLE = 10.0
const PLAYER_Y = 980
const FLIP_Y = 320
const CORE_R = 18
const RAIL_L = 70
const RAIL_R = W - 70

const SHIFTS: ShiftKind[] = ['gravity', 'mirror', 'hyper', 'twin', 'eclipse']

const SHIFT_INFO: Record<ShiftKind, { name: string; icon: string; color: string; desc: string }> = {
  gravity: { name: 'GRAVITY FLIP', icon: '⇅', color: '#F59E0B', desc: 'Up is down. Ride the inversion.' },
  mirror:  { name: 'MIRROR CONTROLS', icon: '⇋', color: '#A78BFA', desc: 'Left is right. Stay sharp.' },
  hyper:   { name: 'HYPER-SPEED RUSH', icon: '⚡', color: '#38BDF8', desc: '2x speed. Bonus shards.' },
  twin:    { name: 'TWIN-CORE SPLIT', icon: '◎◎', color: '#F472B6', desc: 'Two cores. One mind.' },
  eclipse: { name: 'SOLAR ECLIPSE', icon: '◐', color: '#D4AF37', desc: 'Darkness closes in.' },
}

export class GameShell {
  private canvas: HTMLCanvasElement
  private ctx: CanvasRenderingContext2D
  private viewport: Viewport
  private input: Input
  private shake: ScreenShake
  private sound: SoundEngine
  private particles: ParticleEmitter
  private popups: ScorePopupSystem

  private state: GameState = 'title'
  private score = 0
  private best = 0
  private readonly bestKey = 'chrono10_best_v1'
  private readonly fxKey = 'chrono10_reduced_fx_v1'
  private raf = 0
  private lastTs = 0

  // 10-second cycle
  private cycleTime = 0
  private cycleIndex = 0
  private multiplier = 1
  private maxMultiplier = 1
  private shift: ShiftKind = 'gravity'
  private shiftActive = false
  private nextShift: ShiftKind = 'mirror'
  private shiftBag: ShiftKind[] = []
  private telegraphShown = false
  private lastCountdownSec = 10
  private shiftFlash = 0
  private hitStop = 0

  // Player
  private playerX = W / 2
  private playerTargetX = W / 2
  private gravityDir: 1 | -1 = 1
  private playerY = PLAYER_Y
  private trail: TrailPoint[] = []

  // World
  private gates: Gate[] = []
  private shards: Shard[] = []
  private scrollY = 0
  private speed = 240
  private spawnGateTimer = 0
  private spawnShardTimer = 0

  // Time-Freeze Pulse
  private shardBank = 0
  private freezeTime = 0
  private readonly freezeDuration = 1.7
  private pulseFx = 0

  // Run stats / feel
  private grazes = 0
  private shardsCollected = 0
  private pulsesUsed = 0
  private bestPulseShatter = 0
  private countdownPulse = 0
  private reducedFx = false

  // UI
  private message = ''
  private messageTimer = 0
  private gameOverTimer = 0

  constructor(canvas: HTMLCanvasElement, viewport: Viewport) {
    this.canvas = canvas
    this.ctx = canvas.getContext('2d')!
    this.viewport = viewport
    this.input = new Input(canvas, viewport)
    this.shake = new ScreenShake('medium')
    this.sound = new SoundEngine()
    this.particles = new ParticleEmitter()
    this.popups = new ScorePopupSystem()

    this.best = this.loadBest()
    this.reducedFx = this.loadFxPref()
    this.refillBag()
    this.nextShift = this.drawFromBag()
    this.bindInput()
    this.raf = requestAnimationFrame((t) => this.loop(t))
  }

  get soundMuted(): boolean { return this.sound.isMuted }
  toggleMute(): void { this.sound.toggleMute() }
  get reducedFx(): boolean { return this.reducedFx }
  toggleReducedFx(): void {
    this.reducedFx = !this.reducedFx
    try { localStorage.setItem(this.fxKey, this.reducedFx ? '1' : '0') } catch { /* ignore */ }
  }

  private loadBest(): number {
    try { return parseInt(localStorage.getItem(this.bestKey) || '0', 10) || 0 } catch { return 0 }
  }

  private saveBest(): void {
    if (this.score > this.best) {
      this.best = this.score
      try { localStorage.setItem(this.bestKey, String(this.best)) } catch { /* storage blocked */ }
    }
  }

  private loadFxPref(): boolean {
    try { return localStorage.getItem(this.fxKey) === '1' } catch { return false }
  }

  private refillBag(): void {
    this.shiftBag = [...SHIFTS]
    for (let i = this.shiftBag.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1))
      ;[this.shiftBag[i], this.shiftBag[j]] = [this.shiftBag[j], this.shiftBag[i]]
    }
  }

  private drawFromBag(): ShiftKind {
    if (this.shiftBag.length === 0) this.refillBag()
    return this.shiftBag.pop()!
  }

  private bindInput(): void {
    this.input.onTap = (tap) => this.handleTap(tap.x, tap.y)
    this.input.onDoubleTap = () => this.tryFreezePulse()
    this.input.onDrag = (d) => {
      if (this.state !== 'playing') return
      const mirror = this.shiftActive && this.shift === 'mirror' ? -1 : 1
      this.playerTargetX = W / 2 + (d.x - W / 2) * mirror
    }
  }

  private handleTap(x: number, y: number): void {
    if (this.state === 'title') { this.startGame(); return }
    if (this.state === 'gameOver') {
      if (this.gameOverTimer <= 0) this.startGame()
      return
    }
    if (this.state === 'playing') {
      // Bottom-right pulse button
      if (x > W - 170 && y > H - 190) { this.tryFreezePulse(); return }
      const mirror = this.shiftActive && this.shift === 'mirror' ? -1 : 1
      this.playerTargetX = W / 2 + (x - W / 2) * mirror
    }
  }

  private startGame(): void {
    this.state = 'playing'
    this.score = 0
    this.cycleTime = 0
    this.cycleIndex = 0
    this.multiplier = 1
    this.maxMultiplier = 1
    this.shift = 'gravity'
    this.shiftActive = false
    this.gravityDir = 1
    this.playerY = PLAYER_Y
    this.refillBag()
    this.nextShift = this.drawFromBag()
    this.telegraphShown = false
    this.lastCountdownSec = 10
    this.shiftFlash = 0
    this.hitStop = 0
    this.playerX = W / 2
    this.playerTargetX = W / 2
    this.trail = []
    this.gates = []
    this.shards = []
    this.scrollY = 0
    this.speed = 235
    this.spawnGateTimer = 0.68
    this.spawnShardTimer = 0.75
    this.shardBank = 0
    this.freezeTime = 0
    this.pulseFx = 0
    this.grazes = 0
    this.shardsCollected = 0
    this.pulsesUsed = 0
    this.bestPulseShatter = 0
    this.countdownPulse = 0
    this.message = 'SURVIVE 10 SECONDS'
    this.messageTimer = 1.4
    this.sound.playSFX('tap', { volume: 0.5 })
    this.sound.startMusicLoop()
    this.spawnInitialWave()
  }

  private spawnInitialWave(): void {
    for (let i = 0; i < 4; i++) {
      this.spawnGate(-i * 330 - 180)
      if (i % 2 === 0) this.spawnShard(-i * 310 - 320)
    }
  }

  private applyShift(kind: ShiftKind): void {
    this.shift = kind
    this.shiftActive = true
    this.cycleIndex++
    // Permanent Chrono Multiplier: x1 -> x2 -> x3 -> x5 (then keeps climbing)
    const steps = [1, 2, 3, 5, 8, 10]
    this.multiplier = steps[Math.min(this.cycleIndex, steps.length - 1)]
    this.maxMultiplier = Math.max(this.maxMultiplier, this.multiplier)

    // 0.15s hit-stop flash + directional shake + bass drop
    this.hitStop = 0.15
    this.shiftFlash = this.reducedFx ? 0.1 : 0.22
    if (!this.reducedFx) this.shake.start(280)
    this.sound.playSFX('shift', { volume: 0.85 })

    // Reset shift state
    this.gravityDir = 1
    this.speed = 245 + Math.min(120, this.cycleIndex * 10)

    if (kind === 'gravity') {
      this.gravityDir = -1
      this.message = 'GRAVITY FLIP!'
    } else if (kind === 'mirror') {
      this.message = 'MIRROR CONTROLS!'
    } else if (kind === 'hyper') {
      this.speed = 470 + Math.min(70, this.cycleIndex * 8) // ~2x spire velocity
      this.message = 'HYPER-SPEED RUSH!'
    } else if (kind === 'twin') {
      this.message = 'TWIN-CORE SPLIT!'
    } else if (kind === 'eclipse') {
      this.message = 'SOLAR ECLIPSE!'
    }

    this.particles.burst(this.playerX, this.playerY, SHIFT_INFO[kind].color, 34, 340, 950)
    this.particles.burst(this.playerX, this.playerY, '#D4AF37', 16, 220, 800)
    this.popups.add(W / 2, H * 0.42, SHIFT_INFO[kind].name, '#F5E7B2', 30)
    this.popups.add(W / 2, H * 0.42 + 42, `CHRONO MULTIPLIER x${this.multiplier}`, '#38BDF8', 20)

    if (kind === 'hyper') {
      // Bonus shard stream
      for (let i = 0; i < 7; i++) this.spawnShard(140 + i * 110, true)
    }
  }

  private tryFreezePulse(): void {
    if (this.state !== 'playing') return
    if (this.shardBank < 3 || this.freezeTime > 0) {
      if (this.shardBank < 3) this.sound.playSFX('warning', { volume: 0.2 })
      return
    }
    this.shardBank = 0
    this.freezeTime = this.freezeDuration
    this.pulseFx = 1
    this.pulsesUsed++
    if (!this.reducedFx) this.shake.start(200)
    this.sound.playSFX('freeze', { volume: 0.8 })
    this.popups.add(W / 2, H * 0.5, 'TIME FREEZE!', '#38BDF8', 34)

    // Shatter nearby laser gates for bonus points
    let shattered = 0
    for (const g of this.gates) {
      if (g.y > -80 && g.y < H + 80 && Math.abs(g.y - this.playerY) < 480 && !g.passed) {
        g.passed = true
        shattered++
        this.particles.burst(g.gapX, g.y, '#38BDF8', 20, 280, 800)
        this.particles.burst(g.gapX, g.y, '#D4AF37', 12, 200, 700)
        if (g.twin) this.particles.burst(W - g.gapX, g.y, '#38BDF8', 14, 240, 700)
      }
    }
    if (shattered > 0) {
      this.bestPulseShatter = Math.max(this.bestPulseShatter, shattered)
      const pts = shattered * 75 * this.multiplier
      this.score += pts
      this.popups.add(this.playerX, this.playerY - 70, `+${pts} SHATTER`, '#D4AF37', 24)
      this.sound.playSFX('comboUp', { volume: 0.45 })
    }
  }

  private spawnGate(y?: number): void {
    const twin = this.shiftActive && this.shift === 'twin'
    const gapW = twin ? 152 : (this.cycleIndex >= 4 ? 150 : (this.cycleIndex >= 2 ? 162 : 178))
    const margin = gapW / 2 + 86
    const baseGapX = twin
      ? margin + Math.random() * (W / 2 - margin - 24)
      : margin + Math.random() * (W - margin * 2)
    this.gates.push({
      y: y ?? -80,
      baseGapX,
      gapX: baseGapX,
      gapW,
      phase: Math.random() * Math.PI * 2,
      slideSpeed: 0.85 + Math.random() * 1.0 + Math.min(0.5, this.cycleIndex * 0.07),
      slideAmp: Math.min(56, 18 + Math.random() * 30 + this.cycleIndex * 2.5),
      rot: Math.random() * Math.PI * 2,
      spin: (0.8 + Math.random() * 1.0) * (Math.random() < 0.5 ? -1 : 1),
      twin,
      passed: false,
      grazed: false,
    })
  }

  private spawnShard(y?: number, bonus = false): void {
    const margin = 90
    const x = margin + Math.random() * (W - margin * 2)
    this.shards.push({ x, y: y ?? -40, r: bonus ? 14 : 12, phase: Math.random() * Math.PI * 2, alive: true })
  }

  private update(dt: number): void {
    if (this.state === 'gameOver' && this.gameOverTimer > 0) this.gameOverTimer -= dt
    this.particles.update(dt * 1000)
    this.popups.update(dt * 1000)

    if (this.state !== 'playing') return

    // 0.15s hit-stop on reality shift (world frozen, flash & juice continue)
    if (this.hitStop > 0) {
      this.hitStop -= dt
      this.shiftFlash = Math.max(0, this.shiftFlash - dt)
      return
    }

    this.cycleTime += dt
    this.scrollY += this.speed * dt

    // Final 3..2..1 telegraph + accelerating clockwork tick
    const timeLeft = Math.max(0, CYCLE - this.cycleTime)
    const sec = Math.ceil(timeLeft)
    if (timeLeft <= 3.0 && !this.telegraphShown) {
      this.telegraphShown = true
      this.message = `NEXT: ${SHIFT_INFO[this.nextShift].name}`
      this.messageTimer = 1.0
    }
    if (timeLeft <= 3.0 && sec !== this.lastCountdownSec) {
      this.lastCountdownSec = sec
      this.countdownPulse = 1
      if (!this.reducedFx) this.shake.start(90)
      this.sound.playSFX('warning', { volume: 0.28 })
    }
    if (timeLeft <= 3.0) this.sound.playChronoTick(sec)
    if (this.countdownPulse > 0) this.countdownPulse = Math.max(0, this.countdownPulse - dt * 2.6)

    // Reality shift at 0.0s
    if (this.cycleTime >= CYCLE) {
      this.cycleTime -= CYCLE
      this.applyShift(this.nextShift)
      this.nextShift = this.drawFromBag()
      this.telegraphShown = false
      this.lastCountdownSec = 10
    }

    // Player follow (ultra-responsive one-thumb drag / mouse drag)
    const follow = this.shiftActive && this.shift === 'hyper' ? 0.2 : 0.15
    this.playerX += (this.playerTargetX - this.playerX) * follow
    this.playerX = Math.max(RAIL_L + CORE_R, Math.min(RAIL_R - CORE_R, this.playerX))

    const targetY = this.gravityDir === 1 ? PLAYER_Y : FLIP_Y
    this.playerY += (targetY - this.playerY) * 0.12

    // Volumetric trail
    this.trail.unshift({ x: this.playerX, y: this.playerY, a: 1 })
    if (this.trail.length > 22) this.trail.pop()
    for (let i = 0; i < this.trail.length; i++) this.trail[i].a = 1 - i / this.trail.length

    if (this.freezeTime > 0) this.freezeTime = Math.max(0, this.freezeTime - dt)
    if (this.pulseFx > 0) this.pulseFx = Math.max(0, this.pulseFx - dt * 1.4)
    if (this.shiftFlash > 0) this.shiftFlash = Math.max(0, this.shiftFlash - dt)
    if (this.messageTimer > 0) this.messageTimer -= dt

    const frozen = this.freezeTime > 0
    const hyper = this.shiftActive && this.shift === 'hyper'
    const worldSpeed = this.speed * (frozen ? 0.14 : 1)

    // Spawns
    this.spawnGateTimer -= dt * (hyper ? 1.35 : 1)
    this.spawnShardTimer -= dt * (hyper ? 2.1 : 1)
    if (this.spawnGateTimer <= 0) {
      this.spawnGate(-70)
      this.spawnGateTimer = hyper ? 0.78 : 1.05
    }
    if (this.spawnShardTimer <= 0) {
      this.spawnShard(-40, hyper)
      this.spawnShardTimer = hyper ? 0.5 : 0.86
    }

    // Gates
    for (const g of this.gates) {
      g.y += worldSpeed * dt
      if (!frozen) {
        g.rot += g.spin * dt
        g.phase += g.slideSpeed * dt
        const half = g.gapW / 2
        const lo = RAIL_L + half + 24
        const hi = RAIL_R - half - 24
        g.gapX = Math.max(lo, Math.min(hi, g.baseGapX + Math.sin(g.phase) * g.slideAmp))
      }
      if (!g.passed && g.y > this.playerY + 34) {
        g.passed = true
        this.score += 12 * this.multiplier
      }
      if (!g.passed && !frozen) {
        this.checkGraze(g)
        if (this.checkGateCollision(g)) {
          this.triggerGameOver()
          return
        }
      }
    }
    this.gates = this.gates.filter(g => g.y < H + 120)

    // Shards
    for (const s of this.shards) {
      if (!s.alive) continue
      s.y += worldSpeed * dt * 0.92
      s.phase += dt * 4
      const collectR = s.r + CORE_R + 10
      const d1 = Math.hypot(s.x - this.playerX, s.y - this.playerY)
      const d2 = (this.shiftActive && this.shift === 'twin')
        ? Math.hypot(s.x - (W - this.playerX), s.y - this.playerY)
        : Infinity
      if (d1 < collectR || d2 < collectR) {
        s.alive = false
        this.collectShard(s.x, s.y)
      }
    }
    this.shards = this.shards.filter(s => s.alive && s.y < H + 90)

    // Survival score
    this.score += dt * 3 * this.multiplier
  }

  private collectShard(x: number, y: number): void {
    const pts = 25 * this.multiplier
    this.score += Math.floor(pts)
    this.shardBank++
    this.shardsCollected++
    this.sound.playSFX('shard', { volume: 0.7 })
    this.particles.burst(x, y, '#38BDF8', this.reducedFx ? 8 : 15, 190, 700)
    this.particles.burst(x, y, '#FFFFFF', this.reducedFx ? 3 : 6, 130, 500)
    this.popups.add(x, y - 10, `+${Math.floor(pts)}`, '#7DD3FC', 22)
    if (this.shardBank >= 3) {
      this.shardBank = 3
      this.popups.add(W / 2, H - 200, 'PULSE READY! DOUBLE-TAP', '#D4AF37', 20)
      this.sound.playSFX('comboUp', { volume: 0.4 })
    }
  }

  private checkGateCollision(g: Gate): boolean {
    const band = 22
    if (Math.abs(g.y - this.playerY) > band) return false
    const half = g.gapW / 2 - CORE_R * 0.55
    const inGap = (px: number, cx: number) => Math.abs(px - cx) < half

    if (g.twin) {
      // Symmetric dual gaps: each core must align with its mirrored gap
      const gap2 = W - g.gapX
      const leftIn = inGap(this.playerX, g.gapX) || inGap(this.playerX, gap2)
      const rightIn = inGap(W - this.playerX, gap2) || inGap(W - this.playerX, g.gapX)
      return !(leftIn && rightIn)
    }
    return !inGap(this.playerX, g.gapX)
  }

  private checkGraze(g: Gate): void {
    if (g.grazed || g.passed) return
    const band = 28
    if (Math.abs(g.y - this.playerY) > band) return
    const safeHalf = g.gapW / 2 - CORE_R * 0.55
    const grazeMargin = 28
    const nearMiss = (px: number, cx: number) => { const d = Math.abs(px - cx); return d >= safeHalf && d < safeHalf + grazeMargin }
    let grazed = false
    if (g.twin) {
      const gap2 = W - g.gapX
      grazed = nearMiss(this.playerX, g.gapX) || nearMiss(this.playerX, gap2) || nearMiss(W - this.playerX, gap2) || nearMiss(W - this.playerX, g.gapX)
    } else {
      grazed = nearMiss(this.playerX, g.gapX)
    }
    if (!grazed) return
    g.grazed = true
    this.grazes++
    const pts = 15 * this.multiplier
    this.score += pts
    this.sound.playSFX('dash', { volume: 0.35 })
    this.popups.add(this.playerX, this.playerY - 50, `GRAZE +${pts}`, '#FDE68A', 18)
    if (!this.reducedFx) this.particles.burst(this.playerX, this.playerY - 10, '#FDE68A', 8, 140, 450)
  }

  private triggerGameOver(): void {
    this.state = 'gameOver'
    this.saveBest()
    this.sound.stopMusic()
    this.sound.playSFX('gameOver', { volume: 0.85 })
    this.shake.start(500)
    this.particles.burst(this.playerX, this.playerY, '#FF6B6B', 42, 340, 1100)
    this.particles.burst(this.playerX, this.playerY, '#D4AF37', 22, 230, 900)
    this.gameOverTimer = 0.65
  }

  // ========================= RENDER =========================

  private loop(ts: number): void {
    const dt = Math.min(0.05, (ts - this.lastTs) / 1000 || 0.016)
    this.lastTs = ts
    this.update(dt)
    this.render()
    this.raf = requestAnimationFrame((t) => this.loop(t))
  }

  private render(): void {
    const ctx = this.ctx
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    ctx.save()
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    const shake = this.shake.getOffset()
    ctx.translate(shake.x, shake.y)

    this.drawBackground(ctx)
    this.drawGates(ctx)
    this.drawShards(ctx)
    this.drawPulseShockwave(ctx)
    this.drawPlayer(ctx)
    this.particles.draw(ctx)
    this.popups.draw(ctx)

    if (this.shiftActive && this.shift === 'eclipse' && this.state === 'playing') this.drawEclipse(ctx)

    this.drawHUD(ctx)

    if (this.shiftFlash > 0) {
      ctx.fillStyle = `rgba(245,231,178,${Math.min(this.reducedFx ? 0.18 : 0.42, this.shiftFlash * 2)})`
      ctx.fillRect(0, 0, W, H)
    }
    // Subtle 3..2..1 pulse for readability (accessibility-friendly in reduced-fx mode)
    if (this.countdownPulse > 0 && this.state === 'playing') {
      const a = this.countdownPulse * (this.reducedFx ? 0.08 : 0.16)
      ctx.fillStyle = `rgba(248,113,113,${a})`
      ctx.fillRect(0, 0, W, H)
    }

    if (this.state === 'title') this.drawTitle(ctx)
    if (this.state === 'gameOver') this.drawGameOver(ctx)

    ctx.restore()
  }

  private palette() {
    if (!this.shiftActive) return { accent: '#38BDF8', glow: '#7DD3FC', bg2: '#0B1220' }
    switch (this.shift) {
      case 'gravity': return { accent: '#F59E0B', glow: '#FCD34D', bg2: '#161009' }
      case 'mirror':  return { accent: '#A78BFA', glow: '#C4B5FD', bg2: '#120D1E' }
      case 'hyper':   return { accent: '#38BDF8', glow: '#7DD3FC', bg2: '#081522' }
      case 'twin':    return { accent: '#F472B6', glow: '#F9A8D4', bg2: '#180D18' }
      case 'eclipse': return { accent: '#D4AF37', glow: '#F5E7B2', bg2: '#0A0A0D' }
    }
  }

  private hexToRgba(hex: string, a: number): string {
    const h = hex.replace('#', '')
    const full = h.length === 3 ? h.split('').map(c => c + c).join('') : h
    const n = parseInt(full, 16)
    return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`
  }

  private drawBackground(ctx: CanvasRenderingContext2D): void {
    const pal = this.palette()
    const g = ctx.createLinearGradient(0, 0, 0, H)
    g.addColorStop(0, '#07090F')
    g.addColorStop(0.5, pal.bg2)
    g.addColorStop(1, '#07090F')
    ctx.fillStyle = g
    ctx.fillRect(0, 0, W, H)

    // Layered parallax clockwork gears
    const t = performance.now() * 0.001
    this.drawGear(ctx, 120, 230, 140, 12, t * 0.20 + this.scrollY * 0.0005, 'rgba(212,175,55,0.075)', 'rgba(56,189,248,0.05)')
    this.drawGear(ctx, W - 90, 540, 180, 16, -t * 0.15 + this.scrollY * 0.0004, 'rgba(212,175,55,0.055)', 'rgba(56,189,248,0.04)')
    this.drawGear(ctx, 110, 960, 200, 18, t * 0.12 + this.scrollY * 0.00035, 'rgba(212,175,55,0.045)', 'rgba(56,189,248,0.035)')
    this.drawGear(ctx, W - 120, 1140, 120, 10, -t * 0.25 + this.scrollY * 0.0006, 'rgba(212,175,55,0.065)', 'rgba(56,189,248,0.05)')

    // Spire rails + scrolling tick marks
    ctx.strokeStyle = 'rgba(212,175,55,0.12)'
    ctx.lineWidth = 2
    for (const x of [RAIL_L, RAIL_R]) {
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke()
    }
    ctx.strokeStyle = this.hexToRgba(pal.accent, 0.14)
    ctx.lineWidth = 1
    const spacing = 80
    const off = this.scrollY % spacing
    for (let y = -spacing; y < H + spacing; y += spacing) {
      const yy = y + off
      ctx.beginPath(); ctx.moveTo(RAIL_L, yy); ctx.lineTo(RAIL_L + 28, yy); ctx.stroke()
      ctx.beginPath(); ctx.moveTo(RAIL_R - 28, yy); ctx.lineTo(RAIL_R, yy); ctx.stroke()
    }

    // Center lane volumetric glow
    const cg = ctx.createRadialGradient(W / 2, H * 0.55, 40, W / 2, H * 0.55, 440)
    cg.addColorStop(0, this.hexToRgba(pal.accent, 0.085))
    cg.addColorStop(1, this.hexToRgba(pal.accent, 0))
    ctx.fillStyle = cg
    ctx.fillRect(0, 0, W, H)
  }

  private drawGear(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, teeth: number, rot: number, c1: string, c2: string): void {
    ctx.save()
    ctx.translate(x, y)
    ctx.rotate(rot)
    ctx.fillStyle = c1
    for (let i = 0; i < teeth; i++) {
      const a = (i / teeth) * Math.PI * 2
      const tw = (Math.PI * 2 / teeth) * 0.35
      ctx.beginPath()
      ctx.moveTo(Math.cos(a - tw) * (r * 0.82), Math.sin(a - tw) * (r * 0.82))
      ctx.lineTo(Math.cos(a - tw * 0.6) * r, Math.sin(a - tw * 0.6) * r)
      ctx.lineTo(Math.cos(a + tw * 0.6) * r, Math.sin(a + tw * 0.6) * r)
      ctx.lineTo(Math.cos(a + tw) * (r * 0.82), Math.sin(a + tw) * (r * 0.82))
      ctx.closePath(); ctx.fill()
    }
    ctx.strokeStyle = c1; ctx.lineWidth = 3
    ctx.beginPath(); ctx.arc(0, 0, r * 0.78, 0, Math.PI * 2); ctx.stroke()
    ctx.strokeStyle = c2; ctx.lineWidth = 2
    ctx.beginPath(); ctx.arc(0, 0, r * 0.55, 0, Math.PI * 2); ctx.stroke()
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2
      ctx.beginPath()
      ctx.moveTo(Math.cos(a) * r * 0.2, Math.sin(a) * r * 0.2)
      ctx.lineTo(Math.cos(a) * r * 0.72, Math.sin(a) * r * 0.72)
      ctx.stroke()
    }
    ctx.fillStyle = c2
    ctx.beginPath(); ctx.arc(0, 0, r * 0.12, 0, Math.PI * 2); ctx.fill()
    ctx.restore()
  }

  private drawGates(ctx: CanvasRenderingContext2D): void {
    for (const g of this.gates) {
      if (g.y > -140 && g.y < H + 140) this.drawGate(ctx, g)
    }
  }

  private drawGate(ctx: CanvasRenderingContext2D, g: Gate): void {
    const pal = this.palette()
    const half = g.gapW / 2
    const gaps = g.twin ? [g.gapX, W - g.gapX] : [g.gapX]
    const segments: Array<[number, number]> = []
    let cur = RAIL_L
    for (const gc of gaps) {
      const left = gc - half
      const right = gc + half
      if (left > cur) segments.push([cur, left])
      cur = Math.max(cur, right)
    }
    if (cur < RAIL_R) segments.push([cur, RAIL_R])

    ctx.save()
    // Rotating clockwork laser emitters at the rails
    this.drawGear(ctx, RAIL_L, g.y, 30, 8, g.rot, 'rgba(212,175,55,0.32)', 'rgba(248,113,113,0.45)')
    this.drawGear(ctx, RAIL_R, g.y, 30, 8, -g.rot, 'rgba(212,175,55,0.32)', 'rgba(248,113,113,0.45)')

    // Faint guide rail
    ctx.strokeStyle = 'rgba(212,175,55,0.14)'
    ctx.lineWidth = 1
    ctx.beginPath(); ctx.moveTo(RAIL_L, g.y); ctx.lineTo(RAIL_R, g.y); ctx.stroke()

    // Dangerous laser segments (exact collision spans)
    for (const [x1, x2] of segments) {
      if (x2 - x1 < 2) continue
      ctx.shadowColor = '#F87171'
      ctx.shadowBlur = 18
      ctx.strokeStyle = g.passed ? 'rgba(248,113,113,0.22)' : 'rgba(248,113,113,0.92)'
      ctx.lineWidth = 8
      ctx.lineCap = 'round'
      ctx.beginPath(); ctx.moveTo(x1, g.y); ctx.lineTo(x2, g.y); ctx.stroke()

      ctx.shadowBlur = 0
      ctx.strokeStyle = g.passed ? 'rgba(253,230,138,0.25)' : '#FDE68A'
      ctx.lineWidth = 2
      ctx.beginPath(); ctx.moveTo(x1, g.y); ctx.lineTo(x2, g.y); ctx.stroke()
    }

    // Safe gap brackets & rotating gap cog
    for (const gc of gaps) {
      ctx.strokeStyle = this.hexToRgba(pal.accent, g.passed ? 0.2 : 0.85)
      ctx.lineWidth = 3
      ctx.beginPath()
      ctx.moveTo(gc - half, g.y - 14); ctx.lineTo(gc - half, g.y + 14)
      ctx.moveTo(gc + half, g.y - 14); ctx.lineTo(gc + half, g.y + 14)
      ctx.stroke()

      ctx.strokeStyle = this.hexToRgba(pal.accent, g.passed ? 0.1 : 0.3)
      ctx.lineWidth = 2
      ctx.beginPath(); ctx.arc(gc, g.y, half * 0.55, g.rot, g.rot + Math.PI * 1.2); ctx.stroke()
      ctx.beginPath(); ctx.arc(gc, g.y, half * 0.55, g.rot + Math.PI, g.rot + Math.PI * 1.85); ctx.stroke()
    }
    ctx.restore()
  }

  private drawShards(ctx: CanvasRenderingContext2D): void {
    for (const s of this.shards) {
      if (!s.alive) continue
      const pulse = 1 + Math.sin(s.phase) * 0.15
      ctx.save()
      ctx.translate(s.x, s.y)
      ctx.rotate(s.phase * 0.5)
      ctx.shadowColor = '#38BDF8'
      ctx.shadowBlur = 18
      ctx.fillStyle = 'rgba(56,189,248,0.18)'
      ctx.beginPath(); ctx.arc(0, 0, s.r * 2.2 * pulse, 0, Math.PI * 2); ctx.fill()
      ctx.shadowBlur = 8
      ctx.fillStyle = '#7DD3FC'
      ctx.beginPath()
      ctx.moveTo(0, -s.r * 1.4 * pulse)
      ctx.lineTo(s.r * pulse, 0)
      ctx.lineTo(0, s.r * 1.4 * pulse)
      ctx.lineTo(-s.r * pulse, 0)
      ctx.closePath()
      ctx.fill()
      ctx.strokeStyle = '#E0F2FE'
      ctx.lineWidth = 1.5
      ctx.stroke()
      ctx.restore()
    }
  }

  private drawPulseShockwave(ctx: CanvasRenderingContext2D): void {
    if (this.pulseFx <= 0) return
    const p = 1 - this.pulseFx
    ctx.save()
    ctx.strokeStyle = `rgba(56,189,248,${this.pulseFx * 0.75})`
    ctx.lineWidth = 5 * this.pulseFx + 1
    ctx.shadowColor = '#38BDF8'
    ctx.shadowBlur = 20
    ctx.beginPath(); ctx.arc(this.playerX, this.playerY, 30 + p * 560, 0, Math.PI * 2); ctx.stroke()
    ctx.restore()
  }

  private drawPlayer(ctx: CanvasRenderingContext2D): void {
    // Volumetric trail
    for (let i = this.trail.length - 1; i >= 0; i--) {
      const p = this.trail[i]
      const t = i / Math.max(1, this.trail.length)
      const alpha = (1 - t) * 0.32
      const r = CORE_R * (1.1 - t * 0.65)
      ctx.fillStyle = `rgba(56,189,248,${alpha})`
      ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, Math.PI * 2); ctx.fill()
      if (this.shiftActive && this.shift === 'twin') {
        ctx.fillStyle = `rgba(244,114,182,${alpha})`
        ctx.beginPath(); ctx.arc(W - p.x, p.y, r, 0, Math.PI * 2); ctx.fill()
      }
    }
    this.drawCore(ctx, this.playerX, this.playerY, '#38BDF8', '#D4AF37')
    if (this.shiftActive && this.shift === 'twin') {
      this.drawCore(ctx, W - this.playerX, this.playerY, '#F472B6', '#D4AF37')
      ctx.strokeStyle = 'rgba(212,175,55,0.28)'
      ctx.lineWidth = 2
      ctx.setLineDash([6, 6])
      ctx.beginPath()
      ctx.moveTo(this.playerX + CORE_R + 6, this.playerY)
      ctx.lineTo(W - this.playerX - CORE_R - 6, this.playerY)
      ctx.stroke()
      ctx.setLineDash([])
    }
  }

  private drawCore(ctx: CanvasRenderingContext2D, x: number, y: number, color: string, accent: string): void {
    ctx.save()
    ctx.translate(x, y)
    const glow = ctx.createRadialGradient(0, 0, 2, 0, 0, CORE_R * 2.8)
    glow.addColorStop(0, color)
    glow.addColorStop(0.4, this.hexToRgba(color, 0.28))
    glow.addColorStop(1, this.hexToRgba(color, 0))
    ctx.fillStyle = glow
    ctx.beginPath(); ctx.arc(0, 0, CORE_R * 2.8, 0, Math.PI * 2); ctx.fill()

    ctx.shadowColor = color
    ctx.shadowBlur = 22
    ctx.fillStyle = '#0B1220'
    ctx.strokeStyle = color
    ctx.lineWidth = 3
    ctx.beginPath(); ctx.arc(0, 0, CORE_R, 0, Math.PI * 2); ctx.fill(); ctx.stroke()

    ctx.shadowBlur = 0
    ctx.strokeStyle = accent
    ctx.lineWidth = 2
    ctx.beginPath(); ctx.arc(0, 0, CORE_R * 0.6, 0, Math.PI * 2); ctx.stroke()
    ctx.fillStyle = color
    ctx.beginPath(); ctx.arc(0, 0, CORE_R * 0.28, 0, Math.PI * 2); ctx.fill()
    ctx.restore()
  }

  private drawEclipse(ctx: CanvasRenderingContext2D): void {
    // Darkness everywhere except a spotlight cone rising from the core
    const px = this.playerX
    const py = this.playerY
    const topSpread = 250
    const haloR = 120
    ctx.save()
    ctx.fillStyle = 'rgba(2,3,6,0.88)'
    ctx.beginPath()
    ctx.rect(0, 0, W, H)
    // Spotlight cone hole (extends upward ahead of the ascending core)
    ctx.moveTo(px - 26, py)
    ctx.lineTo(px - topSpread, -80)
    ctx.lineTo(px + topSpread, -80)
    ctx.lineTo(px + 26, py)
    ctx.closePath()
    // Small halo around the core
    ctx.moveTo(px + haloR, py)
    ctx.arc(px, py, haloR, 0, Math.PI * 2, true)
    ctx.fill('evenodd')

    // Soft gold rim on cone edges
    ctx.strokeStyle = 'rgba(212,175,55,0.22)'
    ctx.lineWidth = 2
    ctx.beginPath()
    ctx.moveTo(px - 26, py)
    ctx.lineTo(px - topSpread, -80)
    ctx.moveTo(px + 26, py)
    ctx.lineTo(px + topSpread, -80)
    ctx.stroke()
    ctx.restore()
  }

  private drawHUD(ctx: CanvasRenderingContext2D): void {
    ctx.save()
    ctx.fillStyle = 'rgba(7,9,15,0.55)'
    ctx.fillRect(0, 0, W, 96)
    ctx.strokeStyle = 'rgba(212,175,55,0.18)'
    ctx.lineWidth = 1
    ctx.beginPath(); ctx.moveTo(0, 96); ctx.lineTo(W, 96); ctx.stroke()

    ctx.font = '800 24px Manrope, sans-serif'
    ctx.fillStyle = '#F5E7B2'
    ctx.textAlign = 'left'
    ctx.textBaseline = 'alphabetic'
    ctx.fillText(`SCORE ${Math.floor(this.score)}`, 20, 36)
    ctx.font = '600 14px Manrope, sans-serif'
    ctx.fillStyle = 'rgba(245,231,178,0.75)'
    ctx.fillText(`BEST ${Math.floor(this.best)}`, 20, 60)
    ctx.font = '800 20px Manrope, sans-serif'
    ctx.fillStyle = '#38BDF8'
    ctx.fillText(`CHRONO x${this.multiplier}`, 20, 86)

    // Active shift banner
    const info = SHIFT_INFO[this.shiftActive ? this.shift : this.nextShift]
    ctx.textAlign = 'center'
    ctx.font = '700 14px Manrope, sans-serif'
    ctx.fillStyle = info.color
    ctx.fillText(
      this.shiftActive ? `${info.icon}  ${info.name}` : 'BASE REALITY  ·  FIRST SHIFT IN 10s',
      W / 2 - 24, 86
    )

    this.drawCountdownRing(ctx)
    this.drawPulseHUD(ctx)

    // Flash messages
    if (this.messageTimer > 0 && this.message) {
      ctx.globalAlpha = Math.min(1, this.messageTimer * 2)
      ctx.textAlign = 'center'
      ctx.font = '800 28px Manrope, sans-serif'
      ctx.fillStyle = '#F5E7B2'
      ctx.shadowColor = 'rgba(0,0,0,0.7)'
      ctx.shadowBlur = 10
      ctx.fillText(this.message, W / 2, H * 0.34)
      ctx.shadowBlur = 0
      ctx.globalAlpha = 1
    }

    // 3..2..1 telegraph icon preview
    if (this.state === 'playing') {
      const timeLeft = Math.max(0, CYCLE - this.cycleTime)
      if (timeLeft <= 3.0) this.drawTelegraph(ctx, timeLeft)
    }
    ctx.restore()
  }

  private drawCountdownRing(ctx: CanvasRenderingContext2D): void {
    const cx = W - 84
    const cy = 58
    const r = 48
    const timeLeft = this.state === 'playing' ? Math.max(0, CYCLE - this.cycleTime) : CYCLE
    const frac = timeLeft / CYCLE
    const urgency = timeLeft <= 3 && this.state === 'playing'

    ctx.save()
    ctx.lineWidth = 9
    ctx.strokeStyle = 'rgba(255,255,255,0.09)'
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.stroke()

    const start = -Math.PI / 2
    const end = start + Math.PI * 2 * frac
    const col = urgency ? '#F87171' : (timeLeft <= 5 ? '#D4AF37' : '#38BDF8')
    ctx.strokeStyle = col
    ctx.shadowColor = col
    ctx.shadowBlur = urgency ? 20 : 11
    ctx.lineCap = 'round'
    ctx.beginPath(); ctx.arc(cx, cy, r, start, end, false); ctx.stroke()
    ctx.shadowBlur = 0

    ctx.fillStyle = 'rgba(7,9,15,0.82)'
    ctx.beginPath(); ctx.arc(cx, cy, r - 13, 0, Math.PI * 2); ctx.fill()
    ctx.strokeStyle = 'rgba(212,175,55,0.3)'
    ctx.lineWidth = 1.5
    ctx.stroke()

    // Clockwork 10-second ticks
    for (let i = 0; i < 10; i++) {
      const a = -Math.PI / 2 + (i / 10) * Math.PI * 2
      ctx.strokeStyle = i % 5 === 0 ? 'rgba(245,231,178,0.65)' : 'rgba(245,231,178,0.22)'
      ctx.lineWidth = i % 5 === 0 ? 2 : 1
      ctx.beginPath()
      ctx.moveTo(cx + Math.cos(a) * (r - 11), cy + Math.sin(a) * (r - 11))
      ctx.lineTo(cx + Math.cos(a) * (r - (i % 5 === 0 ? 2 : 5)), cy + Math.sin(a) * (r - (i % 5 === 0 ? 2 : 5)))
      ctx.stroke()
    }

    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.font = '800 20px Manrope, sans-serif'
    ctx.fillStyle = urgency ? '#FCA5A5' : '#F5E7B2'
    ctx.fillText(timeLeft.toFixed(1), cx, cy - 3)
    ctx.font = '700 9px Manrope, sans-serif'
    ctx.fillStyle = 'rgba(245,231,178,0.6)'
    ctx.fillText('SECONDS', cx, cy + 14)
    ctx.restore()
  }

  private drawTelegraph(ctx: CanvasRenderingContext2D, timeLeft: number): void {
    const info = SHIFT_INFO[this.nextShift]
    const pulse = 1 + Math.sin(performance.now() * 0.02) * 0.04
    const x = W / 2
    const y = 156
    ctx.save()
    ctx.translate(x, y)
    ctx.scale(pulse, pulse)
    ctx.fillStyle = 'rgba(7,9,15,0.82)'
    ctx.strokeStyle = info.color
    ctx.lineWidth = 2
    roundRect(ctx, -170, -36, 340, 72, 14)
    ctx.fill(); ctx.stroke()
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.font = '700 30px Manrope, sans-serif'
    ctx.fillStyle = info.color
    ctx.fillText(info.icon, -124, 0)
    ctx.textAlign = 'left'
    ctx.font = '700 13px Manrope, sans-serif'
    ctx.fillStyle = 'rgba(245,231,178,0.78)'
    ctx.fillText(`NEXT SHIFT IN ${Math.ceil(timeLeft)}`, -84, -12)
    ctx.font = '800 18px Manrope, sans-serif'
    ctx.fillStyle = '#F5E7B2'
    ctx.fillText(info.name, -84, 12)
    ctx.textAlign = 'center'
    ctx.font = '900 54px Manrope, sans-serif'
    ctx.fillStyle = '#F87171'
    ctx.globalAlpha = 0.2
    ctx.fillText(String(Math.ceil(timeLeft)), 0, 118)
    ctx.globalAlpha = 1
    ctx.restore()
  }

  private drawPulseHUD(ctx: CanvasRenderingContext2D): void {
    const baseX = W - 170
    const y = H - 58
    ctx.save()
    ctx.textAlign = 'left'
    ctx.textBaseline = 'alphabetic'
    ctx.font = '700 12px Manrope, sans-serif'
    ctx.fillStyle = 'rgba(245,231,178,0.78)'
    ctx.fillText('TIME-FREEZE PULSE', baseX - 12, y - 24)
    for (let i = 0; i < 3; i++) {
      const filled = i < this.shardBank
      ctx.fillStyle = filled ? '#38BDF8' : 'rgba(56,189,248,0.15)'
      ctx.strokeStyle = 'rgba(56,189,248,0.55)'
      ctx.lineWidth = 1.5
      const px = baseX + i * 28
      ctx.beginPath()
      ctx.moveTo(px, y - 10); ctx.lineTo(px + 8, y); ctx.lineTo(px, y + 10); ctx.lineTo(px - 8, y)
      ctx.closePath(); ctx.fill(); ctx.stroke()
    }

    const ready = this.shardBank >= 3 && this.freezeTime <= 0
    const bx = W - 78
    const by = H - 78
    const br = 40
    ctx.beginPath(); ctx.arc(bx, by, br, 0, Math.PI * 2)
    ctx.fillStyle = ready ? 'rgba(56,189,248,0.22)' : 'rgba(255,255,255,0.05)'
    ctx.fill()
    ctx.strokeStyle = ready ? '#38BDF8' : 'rgba(255,255,255,0.22)'
    ctx.lineWidth = 2.5
    ctx.stroke()
    if (ready) {
      ctx.shadowColor = '#38BDF8'; ctx.shadowBlur = 18
      ctx.strokeStyle = '#7DD3FC'; ctx.stroke()
      ctx.shadowBlur = 0
    }
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.font = '800 11px Manrope, sans-serif'
    ctx.fillStyle = ready ? '#E0F2FE' : 'rgba(255,255,255,0.4)'
    ctx.fillText('FREEZE', bx, by - 6)
    ctx.font = '600 9px Manrope, sans-serif'
    ctx.fillText('TAP x2', bx, by + 8)

    if (this.freezeTime > 0) {
      ctx.textBaseline = 'alphabetic'
      ctx.fillStyle = 'rgba(56,189,248,0.14)'
      ctx.fillRect(0, 96, W, 6)
      ctx.fillStyle = '#38BDF8'
      ctx.fillRect(0, 96, W * (this.freezeTime / this.freezeDuration), 6)
      ctx.textAlign = 'center'
      ctx.font = '800 16px Manrope, sans-serif'
      ctx.fillStyle = '#7DD3FC'
      ctx.fillText('TIME FREEZE ACTIVE', W / 2, 128)
    }
    ctx.restore()
  }

  private drawTitle(ctx: CanvasRenderingContext2D): void {
    ctx.save()
    ctx.fillStyle = 'rgba(7,9,15,0.78)'
    ctx.fillRect(0, 0, W, H)

    const t = performance.now() * 0.001
    ctx.strokeStyle = 'rgba(212,175,55,0.25)'
    ctx.lineWidth = 2
    ctx.beginPath(); ctx.arc(W / 2, 410, 172 + Math.sin(t) * 4, 0, Math.PI * 2); ctx.stroke()
    ctx.strokeStyle = 'rgba(56,189,248,0.18)'
    ctx.lineWidth = 3
    ctx.beginPath(); ctx.arc(W / 2, 410, 132, -t, -t + Math.PI * 1.5); ctx.stroke()
    this.drawCore(ctx, W / 2, 410, '#38BDF8', '#D4AF37')

    ctx.textAlign = 'center'
    ctx.fillStyle = '#D4AF37'
    ctx.font = '800 66px Manrope, sans-serif'
    ctx.fillText('CHRONO-10', W / 2, 260)
    ctx.fillStyle = '#7DD3FC'
    ctx.font = '700 19px Manrope, sans-serif'
    ctx.fillText('EVERY 10 SECONDS, REALITY SHIFTS.', W / 2, 300)

    ctx.fillStyle = 'rgba(245,231,178,0.92)'
    ctx.font = '600 18px Manrope, sans-serif'
    ctx.fillText('Drag to pilot the Chrono-Core.', W / 2, 610)
    ctx.fillText('Weave past laser gates and collect Chrono Shards.', W / 2, 640)
    ctx.fillText('3 Shards = Time-Freeze Pulse (double-tap).', W / 2, 670)

    const labels = ['\u21C5 Flip', '\u21CB Mirror', '\u26A1 Hyper', '\u25CE\u25CE Twin', '\u25D0 Eclipse']
    ctx.font = '700 13px Manrope, sans-serif'
    for (let i = 0; i < SHIFTS.length; i++) {
      const px = W / 2 + (i - 2) * 112
      const py = 750
      ctx.fillStyle = 'rgba(255,255,255,0.06)'
      roundRect(ctx, px - 50, py - 19, 100, 38, 10); ctx.fill()
      ctx.strokeStyle = SHIFT_INFO[SHIFTS[i]].color
      ctx.lineWidth = 1.2
      ctx.stroke()
      ctx.fillStyle = SHIFT_INFO[SHIFTS[i]].color
      ctx.fillText(labels[i], px, py + 5)
    }

    const pulse = 0.7 + Math.sin(t * 3) * 0.3
    ctx.globalAlpha = pulse
    ctx.fillStyle = '#F5E7B2'
    ctx.font = '800 30px Manrope, sans-serif'
    ctx.fillText('TAP TO PLAY', W / 2, 900)
    ctx.globalAlpha = 1

    ctx.font = '600 14px Manrope, sans-serif'
    ctx.fillStyle = 'rgba(245,231,178,0.65)'
    ctx.fillText('Best: ' + Math.floor(this.best), W / 2, 940)
    ctx.font = '600 13px Manrope, sans-serif'
    ctx.fillStyle = 'rgba(56,189,248,0.75)'
    ctx.fillText('Built for Slapjam #4 — Theme: 10 Seconds', W / 2, 1180)
    ctx.restore()
  }

  private drawGameOver(ctx: CanvasRenderingContext2D): void {
    ctx.save()
    ctx.fillStyle = 'rgba(7,9,15,0.84)'
    ctx.fillRect(0, 0, W, H)

    ctx.textAlign = 'center'
    ctx.fillStyle = '#F87171'
    ctx.font = '800 54px Manrope, sans-serif'
    ctx.fillText('TIME FRACTURED', W / 2, 360)

    ctx.fillStyle = '#F5E7B2'
    ctx.font = '700 30px Manrope, sans-serif'
    ctx.fillText(`Score: ${Math.floor(this.score)}`, W / 2, 440)
    ctx.font = '600 20px Manrope, sans-serif'
    ctx.fillStyle = 'rgba(245,231,178,0.82)'
    ctx.fillText(`Best: ${Math.floor(this.best)}`, W / 2, 476)

    // Run recap
    const rows = [
      ['Shifts Survived', `${this.cycleIndex}`],
      ['Best Multiplier', `x${this.maxMultiplier}`],
      ['Shards Collected', `${this.shardsCollected}`],
      ['Grazes', `${this.grazes}`],
      ['Pulses Used', `${this.pulsesUsed}${this.bestPulseShatter > 0 ? ` (best shatter ${this.bestPulseShatter})` : ''}`],
    ]
    const boxX = 130, boxY = 520, boxW = 460, rowH = 42
    ctx.fillStyle = 'rgba(255,255,255,0.04)'
    roundRect(ctx, boxX, boxY, boxW, rowH * rows.length + 22, 14)
    ctx.fill()
    ctx.strokeStyle = 'rgba(212,175,55,0.2)'
    ctx.lineWidth = 1
    ctx.stroke()
    ctx.font = '600 17px Manrope, sans-serif'
    for (let i = 0; i < rows.length; i++) {
      const y = boxY + 30 + i * rowH
      ctx.textAlign = 'left'
      ctx.fillStyle = 'rgba(245,231,178,0.72)'
      ctx.fillText(rows[i][0], boxX + 22, y)
      ctx.textAlign = 'right'
      ctx.fillStyle = '#7DD3FC'
      ctx.fillText(rows[i][1], boxX + boxW - 22, y)
    }

    ctx.textAlign = 'center'
    ctx.font = '600 15px Manrope, sans-serif'
    ctx.fillStyle = 'rgba(56,189,248,0.88)'
    ctx.fillText('Tip: graze laser edges for bonus points. The 10s ring never lies.', W / 2, boxY + rowH * rows.length + 62)

    if (this.gameOverTimer <= 0) {
      const pulse = 0.7 + Math.sin(performance.now() * 0.004) * 0.3
      ctx.globalAlpha = pulse
      ctx.fillStyle = '#D4AF37'
      ctx.font = '800 27px Manrope, sans-serif'
      ctx.fillText('TAP TO RESTART', W / 2, 860)
      ctx.globalAlpha = 1
    }
    ctx.restore()
  }
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  const rr = Math.min(r, w / 2, h / 2)
  ctx.beginPath()
  ctx.moveTo(x + rr, y)
  ctx.arcTo(x + w, y, x + w, y + h, rr)
  ctx.arcTo(x + w, y + h, x, y + h, rr)
  ctx.arcTo(x, y + h, x, y, rr)
  ctx.arcTo(x, y, x + w, y, rr)
  ctx.closePath()
}

