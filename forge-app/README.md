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

## How to test

a) Check in: the card shows a countdown, Complete is disabled.
b) Wait 20 minutes (or temporarily set `MIN_STAY_MINUTES=1` on a test server): Complete works and the streak goes up only now.
c) Kill the app during the countdown and reopen: the countdown continues from the server time.
d) Turn on a mock location app: Start is rejected with the Mock location message.
e) Walk out of the radius, then try Complete: `NOT_IN_RADIUS` message.
f) Airplane mode: a friendly retry card, no crash.

## How to test the widget

a) Build a new APK: `eas build --profile preview --platform android`, install it.
b) Long-press the home screen, Widgets, Forge: add both sizes (`ForgeSmall` and `ForgeWide`).
c) Check in: the widget updates within a few seconds or at the next refresh.
d) Change the phone date to tomorrow (or wait for midnight): the widget shows the "Open Forge" stale state. Set the date back.
e) Force close the app: the widget still shows the last snapshot.
f) Rest day: the gray dot and "Rest day".

## How to test Study recording

a) Airplane mode, start a 3-minute session: frames count grows about every 30 seconds.
b) Kill the app mid-session, reopen: the unfinished card appears and Finish works.
c) Press Home mid-session, return: paused state shown, resume works, the gap is not counted.
d) Run 30 minutes with the screen on: the screen stays black and the phone does not sleep.
e) Check storage use after 1 hour (about 120 frames, a few MB).

## How to test Study sync

a) Record a 3-minute session in airplane mode, then turn internet on: it syncs once, today's progress and the streak update.
b) Kill the app mid-sync and reopen: no duplicate session on the server.
c) Two sessions that add up to 30 minutes in one day: the day counts only when the total reaches 30.
d) Play the time-lapse at 1x, 2x, 4x, pause and scrub.
e) Delete frames: numbers stay, player shows the deleted message.
f) Change the phone clock by 10 minutes during a session: the Clock changed chip appears after syncing.

## How to test A1

a) Badges screen shows 13 different badges with different names and colors for Gym and for Study.
b) Home shows the latest badge.
c) A brand new account shows "First badge: Iron Rookie".
d) Earning a badge shows the modal once with the right name.

## How to test A2

a) Check in: the thumbnail shows; kill and reopen the app: it is still there; tap to enlarge.
b) Check in the next day: the thumbnail is replaced.
c) Failed check-in (turn on a mock location app): the old photo stays.
d) Stats and weekly text read like the plain-language examples.
e) Share card: opens, shares to WhatsApp, has no personal data.

## How to test B2

a) Change the goal to 3 h: the card shows "starts tomorrow" and today's goal stays.
b) Start a 2-minute planned session (use the `2 min (dev)` chip in `__DEV__`): at 2:00 the phone vibrates, text changes to "Planned time done", recording keeps going, End works later.
c) Do two sessions in a day: progress adds both, the streak changes only when the goal is reached.
d) Offline: record a session, progress shows "will sync"; after internet returns it syncs once.
e) Practice timer: nothing is saved or counted.
f) Kill the app mid-session and reopen: the unfinished session card appears with the planned length kept.

## How to test B3

a) Switch to Study in History: green days match the days you reached your goal.
b) Tap a day: the time and that day's goal are right, even if you changed the goal later.
c) A day with 1 h 59 min when the goal was 2 h shows as missed or free pass, never done.
d) Study insight sentences are short and correct against your own sessions.
e) Offline: a month you already opened still loads.
f) Sync a new session: the calendar and insights update without restarting.

## How to test C1

a) Home looks like the old circle version plus the badge row and quote card.
b) Calendar and week strip are circles with clear states for Gym and Study.
c) Change the quotes file: the quote changes after a rebuild; change the phone date: next quote.
d) Font size set to large in phone settings: nothing is clipped.

## How to test C2

a) Stats opens with graphs, not paragraphs.
b) The month bars match the calendar counts.
c) Last 30 circles match the calendar.
d) A brand new account shows the 7-day card.
e) Study switch shows the 14-day bars with the goal line.
f) Airplane mode opens cached data.

## How to test C3b

a) Airplane mode, near the gym: Start works, the card says Saved on your phone, countdown runs.
b) After 20 minutes: Complete works, the tag says Waiting to sync.
c) Turn the internet on: sync happens by itself, the streak goes up once, a badge shows if earned.
d) Kill the app while offline and reopen: the record and countdown are still there.
e) Mock location on: rejected locally with the mock message.
f) Change the phone clock by 10 minutes: the check-in still works but the server marks it with a clock flag.
g) Online: Start and Complete behave exactly as before.
