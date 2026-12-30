/**
 * main.ts
 * 
 * Entry point: boots up CHRONO-10 with the canvas.
 * Sets up 720x1280 viewport and starts the game.
 */

import { Viewport } from './engine/Viewport'
import { GameShell } from './engine/GameShell'

document.addEventListener('DOMContentLoaded', () => {
  const canvas = document.createElement('canvas')
  canvas.id = 'game-canvas'
  canvas.width = 720
  canvas.height = 1280
  canvas.style.width = '720px'
  canvas.style.height = '1280px'
  canvas.style.touchAction = 'none'
  canvas.style.display = 'block'

  document.body.style.margin = '0'
  document.body.style.overflow = 'hidden'
  document.body.style.backgroundColor = '#07090F'
  document.body.appendChild(canvas)

  const viewport = new Viewport(canvas)
  const game = new GameShell(canvas, viewport)

  // Wire HUD buttons
  const muteBtn = document.getElementById('mute-btn')
  if (muteBtn) {
    const sync = () => { muteBtn.textContent = game.soundMuted ? '🔇' : '🔊' }
    muteBtn.addEventListener('pointerdown', (e) => {
      e.preventDefault(); e.stopPropagation()
      game.toggleMute(); sync()
    }, { passive: false })
    muteBtn.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation() })
    sync()
  }
  const fxBtn = document.getElementById('fx-btn')
  if (fxBtn) {
    const sync = () => {
      fxBtn.textContent = game.reducedFx ? 'FX-' : 'FX'
      fxBtn.classList.toggle('off', game.reducedFx)
      fxBtn.title = game.reducedFx ? 'Reduced effects on' : 'Full effects on'
    }
    fxBtn.addEventListener('pointerdown', (e) => {
      e.preventDefault(); e.stopPropagation()
      game.toggleReducedFx(); sync()
    }, { passive: false })
    fxBtn.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation() })
    sync()
  }

  // Expose for debugging/testing
  ;(window as any).viewport = viewport
  ;(window as any).game = game
})
