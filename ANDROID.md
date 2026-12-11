# Android build

The Android app wraps the local game with Capacitor. It needs no remote game server.

```bash
npm install
npx cap add android
npm run build
npx cap sync android
cd android
./gradlew assembleDebug
```

APK output: `android/app/build/outputs/apk/debug/app-debug.apk`.

Touch controls: movement joystick, drag the right side to look, plus SWING, ZIP, JUMP, TRICK and DIVE buttons.
