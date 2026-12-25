# Aurelia

Pilot an airship over mountain lakes in this 3D flight simulator built with Three.js. Take the helm on the bridge, watch the crew from the deck, or fly the camera alongside the ship.

**[Play Aurelia](https://didorayaroslav.github.io/Aurelia/)** · [Download the offline game](https://github.com/DidoraYaroslav/Aurelia/raw/refs/heads/main/docs/index.html)

Use a desktop browser with WebGL 2 and hardware acceleration enabled. The game renders at 3840 × 2160 and targets 120 FPS. Actual performance depends on your hardware and browser. To play offline, save the download as `index.html` and open it in your browser. The file includes all game assets.

## Flying the airship

| Action | Controls |
| --- | --- |
| Increase or decrease throttle | ↑ / ↓ or W / S |
| Turn left or right | ← / → or A / D |
| Climb or descend | R / F |
| Select Orbit, Deck, Bridge, or Free camera | 1 / 2 / 3 / 4 |
| Cycle through cameras | C |
| Look around or zoom | Drag the mouse or scroll the wheel |
| Pan in Orbit | Right-drag or hold Shift and drag |
| Pause or resume | P or Esc |
| Toggle sound | M |
| Hide or show the interface | H |
| Open the controls | I or / |

Press **2** repeatedly to visit all four deck viewpoints. In **Free camera**, use WASD to move, Q to descend, E to climb, and Shift to move faster. The arrow keys and R / F still control the airship.

## Emergencies

Between 20 and 75 seconds into a flight, a passenger threatens to set the airship on fire. Press **Enter** within 10 seconds to throw the passenger overboard. If the timer runs out, the airship catches fire and falls.

Press **X** during normal flight to trigger a crash. After impact, press **X** to replay the crash or **Enter** to start a new flight.

## Build from source

With Node.js 18 or later, run this command from the repository root.

```sh
node build.cjs
```

The script checks the JavaScript syntax and compressed data, then builds the standalone game at [`docs/index.html`](docs/index.html). No package installation is required.

| File | Contents |
| --- | --- |
| [`src/frame.html`](src/frame.html) | Page layout, styles, instruments, and menus |
| [`src/main.js`](src/main.js) | Airship, crew, terrain, clouds, flight controls, and cameras |
| [`src/passenger.js`](src/passenger.js) | Passenger behavior, countdown, and animations |
| [`src/crash.js`](src/crash.js) | Fire, damage, impact, and debris |
| [`assets/`](assets/) | Compressed terrain, cloud, and detail data |
| [`vendor/three.r160.min.js`](vendor/three.r160.min.js) | Three.js r160 with its original MIT license notice |
