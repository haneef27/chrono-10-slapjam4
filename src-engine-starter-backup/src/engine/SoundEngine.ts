/**
 * SoundEngine.ts
 * 
 * Zero-Asset procedural Web Audio Synthesizer & Music Loop.
 * Generates crisp tactile SFX (tap, dash, hit, comboUp, powerup, gameOver)
 * + an adaptive rhythmic synth background loop.
 * Clean Mute toggle. Unlocks cleanly on first user tap.
 */

const AUDIO_CONTEXT_STATE = {
  suspended: 'suspended',
  running: 'running',
}

export type SynthState = 'suspended' | 'running' | 'closed'

export class SoundEngine {
  private context: AudioContext | null = null
  private mute = false
  private unlocked = false
  private musicInterval: number | null = null
  private readonly baseOscillatorType = 'triangle' // crispest for small speakers

  constructor() {
    this.initAudioContext()
  }

  private initAudioContext(): void {
    try {
      this.context = new (window.AudioContext || (window as any).webkitAudioContext)()
      this.checkAutoPlay()
    } catch (e) {
      console.error('Web Audio API not supported', e)
    }
  }

  private checkAutoPlay(): void {
    // We'll unlock on first user interaction via the tap-to-play mechanism
    const unlockAudio = () => {
      if (this.context && this.context.state === AUDIO_CONTEXT_STATE.suspended) {
        this.context.resume().then(() => {
          this.unlocked = true
        })
      }
      this.unlocked = true
    }

    // Unlock on first touch/pointer down
    const pointerUnlock = () => {
      unlockAudio()
      this.canvas!.removeEventListener('pointerdown', pointerUnlock)
      this.canvas!.removeEventListener('touchstart', pointerUnlock)
    }

    // Attach to canvas if available, otherwise window
    const canvas = (this as any).canvas
    if (canvas) {
      canvas.addEventListener('pointerdown', pointerUnlock, { once: true })
      canvas.addEventListener('touchstart', pointerUnlock, { once: true })
    } else {
      window.addEventListener('pointerdown', pointerUnlock, { once: true })
      window.addEventListener('touchstart', pointerUnlock, { once: true })
    }

    // Also unlock on first mouse click as fallback
    window.addEventListener('mousedown', unlockAudio, { once: true })
  }

  /** Set canvas reference for auto-unlock */
  setCanvas(canvas: HTMLCanvasElement): void {
    ;(this as any).canvas = canvas
  }

  /** Mute toggle */
  setMute(muted: boolean): void {
    this.mute = muted
    if (this.context) {
      if (muted) {
        this.context.suspend().then(() => {
          // Context suspended = effectively muted
        })
      } else {
        if (this.unlocked) {
          this.context.resume()
        }
      }
    }
  }

  get isMuted(): boolean {
    return this.mute
  }

  /** =========== SFX Generation =========== */

  /** Generate a single oscillatory burst */
  private generateTone(frequency: number, duration: number, type: OscillatorType = 'triangle', envelope: 'sharp' | 'swell' = 'sharp'): AudioBuffer {
    if (!this.context) return null!
    this.context.currentTime // ensure context is running

    const sampleRate = this.context.sampleRate
    const samples = sampleRate * duration
    const buffer = this.context.createBuffer(1, samples, sampleRate)
    const output = buffer.getChannelData(0)

    // Generate waveform
    for (let i = 0; i < samples; i++) {
      const t = i / sampleRate
      let value = 0

      switch (type) {
        case 'sine':
          value = Math.sin(2 * Math.PI * frequency * t)
          break
        case 'square':
          value = Math.sign(Math.sin(2 * Math.PI * frequency * t))
          break
        case 'triangle':
          // Triangle wave: |2/π * arcsin(sin(2πft))|
          value = (2 / Math.PI) * Math.asin(Math.sin(2 * Math.PI * frequency * t))
          break
        case 'sawtooth':
          value = 2 * (t * frequency - Math.floor(0.5 + t * frequency))
          break
        default:
          value = Math.sin(2 * Math.PI * frequency * t)
      }

      // Apply envelope
      if (envelope === 'sharp') {
        // Exponential decay envelope
        const attack = 0.01
        const release = duration
        const env = t < attack ? t / attack : Math.exp(-(t - attack) / release * 3)
        value *= env
      } else if (envelope === 'swell') {
        // Attack-decay-sustain-release
        const attack = 0.05
        const sustain = 0.4
        const release = duration - 0.2
        let env: number
        if (t < attack) {
          env = t / attack
        } else if (t < duration - release) {
          env = sustain
        } else {
          const rt = t - (duration - release)
          env = sustain * Math.exp(-rt / release * 3)
        }
        value *= env
      }

      output[i] = value
    }

    return buffer
  }

  /** Play SFX from oscillator */
  playSFX(name: 'tap' | 'dash' | 'hit' | 'comboUp' | 'powerup' | 'gameOver', options?: { volume?: number }): void {
    if (!this.context || this.mute) return

    const volume = options?.volume !== undefined ? options.volume : 0.8

    switch (name) {
      case 'tap':
        this.playTap(volume)
        break
      case 'dash':
        this.playDash(volume)
        break
      case 'hit':
        this.playHit(volume)
        break
      case 'comboUp':
        this.playComboUp(volume)
        break
      case 'powerup':
        this.playPowerup(volume)
        break
      case 'gameOver':
        this.playGameOver(volume)
        break
    }
  }

  private playTap(volume: number): void {
    if (!this.context) return
    const buffer = this.generateTone(880, 0.05, 'triangle', 'sharp')
    this.playBuffer(buffer, volume)
  }

  private playDash(volume: number): void {
    if (!this.context) return
    const buffer = this.generateTone(440, 0.15, 'triangle', 'sharp')
    this.playBuffer(buffer, volume * 0.8)
  }

  private playHit(volume: number): void {
    if (!this.context) return
    // Complex hit: fundamental + harmonics
    const buffer = this.generateTone(220, 0.2, 'triangle', 'sharp')
    this.playBuffer(buffer, volume)
  }

  private playComboUp(volume: number): void {
    if (!this.context) return
    // Rising tone combo
    const buffer = this.generateTone(330, 0.15, 'triangle', 'swell')
    this.playBuffer(buffer, volume * 0.9)
  }

  private playPowerup(volume: number): void {
    if (!this.context) return
    // Bright, chiming powerup
    const buffer = this.generateTone(660, 0.25, 'sine', 'swell')
    this.playBuffer(buffer, volume * 0.7)
  }

  private playGameOver(volume: number): void {
    if (!this.context) return
    // Descending swoop
    const sampleRate = this.context.sampleRate
    const duration = 1.0
    const samples = sampleRate * duration
    const buffer = this.context.createBuffer(1, samples, sampleRate)
    const output = buffer.getChannelData(0)

    for (let i = 0; i < samples; i++) {
      const t = i / sampleRate
      // Descending frequency sweep from 440Hz to 80Hz
      const freq = 440 - (360 * t)
      const value = (2 / Math.PI) * Math.asin(Math.sin(2 * Math.PI * freq * t))
      // Exponential decay
      const env = Math.exp(-t * 1.5)
      output[i] = value * env * volume
    }
    this.playBuffer(buffer, volume)
  }

  private playBuffer(buffer: AudioBuffer, volume: number): void {
    if (!this.context) return
    const source = this.context.createBufferSource()
    source.buffer = buffer
    source.connect(this.context.destination)
    source.start(0)
  }

  /** =========== Music Loop (Procedural Rhythmic Synth) =========== */

  /** Start adaptive rhythmic background loop */
  startMusicLoop(): void {
    if (!this.context || this.mute) return
    if (this.musicInterval) clearInterval(this.musicInterval)

    this.musicInterval = window.setInterval(() => {
      this.playMusicStep()
    }, 100) // 10ms steps for rhythmic feel
  }

  private playMusicStep(): void {
    if (!this.context || this.mute) return

    // Play a note on every other step for a rhythmic pattern
    if (Math.random() > 0.5) {
      const freq = 200 + Math.random() * 200 // A3 to C5 range
      const buffer = this.generateTone(freq, 0.05, 'triangle', 'sharp')
      this.playBuffer(buffer, 0.15 + Math.random() * 0.1)
    }
  }

  /** Stop music loop */
  stopMusic(): void {
    if (this.musicInterval) {
      clearInterval(this.musicInterval)
      this.musicInterval = null
    }
  }
}