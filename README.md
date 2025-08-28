# Turbo Car — Upgraded (HTML5 Canvas)

This is a modernized, build-free upgrade of your `car` game. It runs in any browser with keyboard **or** touch controls. No external dependencies, no installs.

## Highlights
- Smooth 60 FPS loop with delta time + devicePixelRatio scaling
- Mobile touch controls and desktop keyboard controls
- Nitro boost, coins, traffic cars, particles, pause menu
- Difficulty options, performance mode, and sound (WebAudio bleeps; no sound files required)
- Local highscores saved in `localStorage`
- Simple, clean UI and HUD
- Single-file JS (`src/game.js`) for easy editing

## How to Run
1. Download the ZIP and unzip it.
2. Serve the folder with any static server. Options:
   - VS Code extension “Live Server”
   - `python -m http.server` (Python 3): then open http://localhost:8000
   - XAMPP: copy the folder into `htdocs` and open `http://localhost/upgraded-car-game`

> Opening `index.html` directly from file:// may work, but using a local server is recommended for best results.

## Controls
- **Keyboard**: ← → steer, ↑ accelerate, ↓ brake, **Shift** nitro, **P** pause
- **Touch**: on-screen arrows + NITRO + pause button

## Customize
Open `src/game.js` and tweak:
- `Car` properties (max speed, acceleration, turn rate)
- Spawn rates in `updateSpawns()`
- Colors & styles (car, road, lane lines)
- Difficulty logic & level progression

Have fun, and feel free to extend with sprites, sounds, or leaderboards!
