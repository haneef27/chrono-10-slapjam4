/**
 * main.ts
 * 
 * Entry point: boots up the GameShell with the canvas.
 * Sets up 720×1280 viewport and starts the title screen.
 */

import { Viewport } from './engine/Viewport'
import { GameShell } from './engine/GameShell'

// Wait for DOM content, then initialize
document.addEventListener('DOMContentLoaded', () => {
  // Create canvas element
  const canvas = document.createElement('canvas')
  canvas.id = 'game-canvas'
  canvas.width = 720
  canvas.height = 1280
  canvas.style.width = '720px'
  canvas.style.height = '1280px'
  canvas.style.touchAction = 'none' // prevent scroll/bounce

  // Insert canvas into the page body
  const body = document.body
  body.style.margin = '0'
  body.style.overflow = 'hidden'
  body.style.backgroundColor = '#0a0a0f'
  body.appendChild(canvas)

  // Initialize viewport (handles dpr scaling, letterbox centering)
  const viewport = new Viewport(canvas)

  // Initialize game shell (state machine, input, juice, sound, etc.)
  const game = new GameShell(canvas)

  // Start the calibration mini-demo FPS counter
  // Already handled inside GameShell constructor

  // Make viewport methods available globally for debugging
  ;(window as any).viewport = viewport
  ;(window as any).game = game
})