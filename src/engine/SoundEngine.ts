/**
 * SoundEngine.ts
 * 
 * Zero-Asset procedural Web Audio Synthesizer & Music Loop.
 * Generates crisp tactile SFX + adaptive chrono soundtrack.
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
  private masterGain: GainNode | null = null
  private lastTickTime = 0

  constructor() {
    this.initAudioContext()
  }

  private initAudioContext(): void {
    try {
      this.context = new (window.AudioContext || (window as any).webkitAudioContext)()
      if (this.context) {
        this.masterGain = this.context.createGain()
        this.masterGain.gain.value = 0.7
        this.masterGain.connect(this.context.destination)
      }
      this.checkAutoPlay()
    } catch (e) {
      console.error('Web Audio API not supported', e)
    }
  }

  private checkAutoPlay(): void {
    const unlockAudio = () => {
      if (!this.context) return
      if (this.context.state === AUDIO_CONTEXT_STATE.suspended) {
        this.context.resume().catch(() => {})
      }
      this.unlocked = true
    }
    window.addEventListener('pointerdown', unlockAudio, { once: true })
    window.addEventListener('touchstart', unlockAudio, { once: true })
    window.addEventListener('mousedown', unlockAudio, { once: true })
    window.addEventListener('keydown', unlockAudio, { once: true })
  }

  setCanvas(_canvas: HTMLCanvasElement): void { /* compat */ }

  setMute(muted: boolean): void {
    this.mute = muted
    if (this.masterGain) this.masterGain.gain.value = muted ? 0 : 0.7
    if (this.context) {
      if (muted) this.context.suspend().catch(() => {})
      else if (this.unlocked) this.context.resume().catch(() => {})
    }
  }

  toggleMute(): boolean { this.setMute(!this.mute); return this.mute }

  get isMuted(): boolean { return this.mute }

  private generateTone(frequency: number, duration: number, type: OscillatorType = 'triangle', envelope: 'sharp' | 'swell' = 'sharp', volume = 1): AudioBuffer | null {
    if (!this.context) return null
    const sampleRate = this.context.sampleRate
    const samples = Math.max(1, Math.floor(sampleRate * duration))
    const buffer = this.context.createBuffer(1, samples, sampleRate)
    const output = buffer.getChannelData(0)
    for (let i = 0; i < samples; i++) {
      const t = i / sampleRate
      let value = 0
      switch (type) {
        case 'sine': value = Math.sin(2 * Math.PI * frequency * t); break
        case 'square': value = Math.sign(Math.sin(2 * Math.PI * frequency * t)); break
        case 'triangle': value = (2 / Math.PI) * Math.asin(Math.sin(2 * Math.PI * frequency * t)); break
        case 'sawtooth': value = 2 * (t * frequency - Math.floor(0.5 + t * frequency)); break
        default: value = Math.sin(2 * Math.PI * frequency * t)
      }
      let env = 1
      if (envelope === 'sharp') {
        const attack = 0.01
        env = t < attack ? t / attack : Math.exp(-((t - attack) / Math.max(0.001, duration)) * 4)
      } else {
        const attack = 0.04
        const sustainLevel = 0.45
        const releaseStart = Math.max(attack, duration * 0.6)
        if (t < attack) env = t / attack
        else if (t < releaseStart) env = sustainLevel + (1 - sustainLevel) * Math.exp(-(t - attack) * 2)
        else env = sustainLevel * Math.exp(-((t - releaseStart) / Math.max(0.001, duration - releaseStart)) * 4)
      }
      output[i] = value * env * volume
    }
    return buffer
  }

  private playBuffer(buffer: AudioBuffer | null, volume = 0.5): void {
    if (!this.context || !buffer || this.mute) return
    const source = this.context.createBufferSource()
    source.buffer = buffer
    const gain = this.context.createGain()
    gain.gain.value = volume
    source.connect(gain)
    gain.connect(this.masterGain || this.context.destination)
    source.start(0)
  }

  private playSweep(from: number, to: number, duration: number, volume = 0.4, type: OscillatorType = 'sawtooth'): void {
    if (!this.context || this.mute) return
    const now = this.context.currentTime
    const osc = this.context.createOscillator()
    const gain = this.context.createGain()
    osc.type = type
    osc.frequency.setValueAtTime(from, now)
    osc.frequency.exponentialRampToValueAtTime(Math.max(40, to), now + duration)
    gain.gain.setValueAtTime(0.0001, now)
    gain.gain.exponentialRampToValueAtTime(volume, now + 0.01)
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration)
    osc.connect(gain)
    gain.connect(this.masterGain || this.context.destination)
    osc.start(now)
    osc.stop(now + duration + 0.02)
  }

  playSFX(name: 'tap' | 'dash' | 'hit' | 'comboUp' | 'powerup' | 'gameOver' | 'shard' | 'shift' | 'freeze' | 'warning', options?: { volume?: number }): void {
    if (!this.context || this.mute) return
    const volume = options?.volume ?? 0.7
    switch (name) {
      case 'tap': this.playBuffer(this.generateTone(880, 0.05, 'triangle', 'sharp'), volume); break
      case 'dash': this.playBuffer(this.generateTone(440, 0.12, 'triangle', 'sharp'), volume * 0.8); break
      case 'hit':
        this.playBuffer(this.generateTone(180, 0.18, 'square', 'sharp'), volume * 0.8)
        this.playSweep(220, 90, 0.18, volume * 0.25, 'sawtooth'); break
      case 'comboUp':
        this.playBuffer(this.generateTone(520, 0.12, 'triangle', 'swell'), volume * 0.7)
        this.playBuffer(this.generateTone(780, 0.12, 'sine', 'swell'), volume * 0.35); break
      case 'powerup':
        this.playBuffer(this.generateTone(660, 0.2, 'sine', 'swell'), volume * 0.6)
        this.playBuffer(this.generateTone(990, 0.25, 'triangle', 'swell'), volume * 0.35); break
      case 'gameOver': this.playSweep(440, 70, 0.9, volume * 0.5, 'sawtooth'); break
      case 'shard':
        this.playBuffer(this.generateTone(1046, 0.12, 'sine', 'sharp'), volume * 0.35)
        this.playBuffer(this.generateTone(1568, 0.16, 'sine', 'swell'), volume * 0.25)
        this.playBuffer(this.generateTone(2093, 0.2, 'triangle', 'swell'), volume * 0.18); break
      case 'shift':
        this.playSweep(180, 45, 0.35, volume * 0.7, 'sawtooth')
        this.playBuffer(this.generateTone(90, 0.25, 'square', 'sharp'), volume * 0.35)
        this.playBuffer(this.generateTone(1200, 0.06, 'triangle', 'sharp'), volume * 0.15); break
      case 'freeze':
        this.playSweep(300, 1200, 0.25, volume * 0.25, 'triangle')
        this.playBuffer(this.generateTone(880, 0.18, 'sine', 'swell'), volume * 0.25); break
      case 'warning': this.playBuffer(this.generateTone(660, 0.06, 'square', 'sharp'), volume * 0.25); break
    }
  }

  playChronoTick(secondsLeft: number): void {
    if (!this.context || this.mute) return
    const now = performance.now()
    const interval = secondsLeft <= 1 ? 120 : secondsLeft <= 2 ? 180 : secondsLeft <= 3 ? 260 : 500
    if (now - this.lastTickTime < interval) return
    this.lastTickTime = now
    const freq = secondsLeft <= 1 ? 1200 : secondsLeft <= 2 ? 980 : secondsLeft <= 3 ? 820 : 520
    const vol = secondsLeft <= 3 ? 0.12 : 0.06
    this.playBuffer(this.generateTone(freq, 0.03, 'square', 'sharp'), vol)
  }

  startMusicLoop(): void {
    if (!this.context || this.mute) return
    if (this.musicInterval) clearInterval(this.musicInterval)
    let step = 0
    this.musicInterval = window.setInterval(() => {
      if (!this.context || this.mute) return
      step++
      if (step % 4 === 0) this.playBuffer(this.generateTone(110, 0.08, 'triangle', 'sharp'), 0.08)
      if (step % 2 === 0) this.playBuffer(this.generateTone(220 + (step % 8) * 20, 0.03, 'square', 'sharp'), 0.02)
      if (step % 16 === 0) {
        const notes = [220, 277, 330, 392]
        const f = notes[Math.floor(step / 16) % notes.length]
        this.playBuffer(this.generateTone(f, 0.25, 'sine', 'swell'), 0.03)
      }
    }, 140)
  }

  stopMusic(): void {
    if (this.musicInterval) { clearInterval(this.musicInterval); this.musicInterval = null }
  }
}
