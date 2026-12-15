# forge-app

Mobile app for **Forge** — personal gym-consistency tracker built with Expo, React Native, TypeScript, and expo-router.

## Commands

```powershell
# Type-check
npx tsc --noEmit

# Dev client (Metro)
npx expo start --dev-client -c

# Preview APK build
eas build --profile preview --platform android

# Install update over existing app (preserves local photos & cache)
adb install -r path\to\forge.apk
```

## How to test v1.3

a) Turn on the reminder, set the time 2 minutes ahead, wait: the notification arrives with the right numbers.
b) Check in, then confirm the notification for today is gone (adb or the next time the app opens: no duplicate).
c) Turn the toggle off: nothing arrives.
d) Airplane mode, open the app: the schedule is kept.
e) Deny permission: the blocked hint shows.
f) Reboot the phone: Android may drop alarms. Open the app once and confirm they come back.

## How to test v1.4

a) Open History: green days match your real check-ins.
b) Compare a month where grace was used: amber days appear and the streak number on the home screen agrees.
c) Check in today: today turns green without restarting the app.
d) Airplane mode: a month you already opened still loads.
e) Try the prev arrow at the first month and the next arrow at the current month: both are disabled.
f) Sunday shows the rest style, and a Sunday check-in shows green.

## How to test v1.5

a) Open Stats: totals match your real check-ins and the calendar.
b) Check in today: Stats updates without restarting the app.
c) New or empty account: shows the Building your stats card.
d) Airplane mode: Stats still opens from cache.
e) Weekly summary: temporarily set the test time 2 minutes ahead in `__DEV__` (or tap "Send test weekly summary in 5 seconds" on Profile) and confirm the text; turn the toggle off and confirm nothing arrives.
