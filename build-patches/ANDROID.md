# Android build

The project uses Capacitor. The repository's GitHub Actions workflow creates the Android project, synchronizes the bundled game assets, and produces a debug-signed APK.

Local prerequisites: Node.js 22, Java 21, Android SDK command-line tools, and Android platform/build tools.

```bash
npm install
npm run android:apk
```

The first run creates the `android/` project automatically. The generated APK is:

`android/app/build/outputs/apk/debug/app-debug.apk`

The APK includes the local web game and touch controls: a lower-left movement joystick, right-side camera drag, and SWING / ZIP / JUMP / TRICK / DIVE buttons. It is debug-signed and is not a Play Store release-signed package.
