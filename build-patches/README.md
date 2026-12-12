# Apex Swing

A 3D rooftop-swinging game built with Three.js. It includes a procedural city, web-swinging and zip movement, traffic and pedestrians, challenges, progression, audio, desktop keyboard/mouse controls, and mobile touch controls.

## Downloadable builds

The GitHub Actions workflow creates:

- `Apex-Swing.html` — one self-contained offline HTML file for desktop or mobile browsers.
- `Apex-Swing-Android.apk` — Android debug APK with touch controls.
- Windows portable `.exe` — run without installing.
- Windows setup `.exe` — installer with desktop and Start Menu shortcuts.

Completed releases appear under the repository's **Releases** page.

## Controls

**Desktop:** WASD / arrow keys to move, mouse drag to look, E / left-click to swing, F / right-click to zip, Space to jump, Q to trick, Shift to dive, C for challenges, V to cycle suits, and Escape to pause.

**Mobile:** use the lower-left movement joystick, drag on the right side to look, and hold/tap SWING, ZIP, JUMP, TRICK, or DIVE.

## Local development

Requirements: Node.js 22. Android builds additionally need Java 21 and the Android SDK. Windows desktop packaging should be run on Windows.

```bash
npm install
npm run dev
```

Build the standalone HTML:

```bash
npm run build
```

Build the Windows portable app and installer on Windows:

```bash
npm run desktop:build
```

Build the Android APK after installing Java and Android SDK:

```bash
npm run android:apk
```

Run game logic tests and type-checking:

```bash
npm test
npm run lint
```
