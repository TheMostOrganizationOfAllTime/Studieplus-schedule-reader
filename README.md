# Studie+ Schedule Reader

An alarm clock that reads your schedule from Studie+ and sets itself, so you never again have to do it yourself and are never woken too late or too early.

The repository has two parts:

- **The Android app** (`clients/Android`) shows your schedule, wakes you in time for your first lesson and tells you about homework. With your own Unilogin it needs nothing else.
- **The class server** (`server`) is for people who don't want to type their Unilogin into an app. One person hosts it, and everyone else only tells the app which classes they are in.

## What the app does

- Sets an alarm for the first lesson of every day, and checks the schedule again before it rings in case something was moved or cancelled.
- Shows the schedule in the colors of Studie+: **blue** has homework, **green** has a note, **yellow** has neither. Tap a lesson for the details.
- Lets you skip a single lesson (hold it), or always ignore a subject, teacher or room. Skipped lessons are faded and crossed out.
- Has a **Not coming** button for sick days. It turns off the next alarm and turns itself back on afterwards.
- Notifies you of the homework for the next school day when your last lesson is over, and of your first lesson when the alarm rings.
- Has two home screen widgets: the schedule, and the Not coming button.

### Login or class server?

|                     | Your own Unilogin          | Class server                                                      |
| ------------------- | -------------------------- | ----------------------------------------------------------------- |
| Schedule            | Exactly yours              | Put together from your classes, so it can be slightly off          |
| Checked before the alarm | Yes                   | Yes, the server then compares its copy with Studie+               |
| Weeks               | Any, past and future       | This week and the next. Past days only if you choose to save them |
| Your password       | Stored encrypted on the phone | Not needed                                                     |

You should **never _EVER_** type your password into a program that asks for it unless you trust it and understand what it does with it. This app only sends it to Unilogin's own pages, over https. You can check that yourself in [`unilogin.ts`](clients/Android/src/lib/unilogin.ts).

## Installing the app

You need a phone with Android 7 or newer.

1. Open the [releases page](https://github.com/TheMostOrganizationOfAllTime/Studieplus-schedule-reader/releases) on your phone and download `studieplus-alarm.apk` from the newest release. If there is no release yet, [build the app yourself](#building-the-app-yourself).
2. Open the downloaded file. Android asks if your browser may install apps. Allow it, go back, and press **Install**. If Play Protect warns that it doesn't know the app, choose to install it anyway. The warning is there because the app isn't from the Play Store.
3. Open **Studie+ Alarm** and choose where your schedule comes from:
   - **My Unilogin**: type your username and password, and press **Log in**. It can take up to a minute.
   - **Class server**: type the address you got from whoever hosts it, for example `http://192.168.1.5:3000`, and add every class you are in.
4. Set how long you need for getting ready and for getting to school.
5. If a box called **Make sure the alarm works** is shown, press each button in it. Without these permissions Android can stop the alarm.
6. Press **Try the alarm** once, so you know what it sounds like and that it is loud enough.

Some phones (Xiaomi, Huawei, OnePlus, Oppo and Samsung among others) stop apps in the background on their own. Search for your phone on [dontkillmyapp.com](https://dontkillmyapp.com) if the alarm or the widgets stop updating.

### Adding the widgets

In the app, open the settings and press one of the lines under **Home screen widgets**. You can also hold an empty spot on the home screen, choose **Widgets** and find **Studie+ Alarm**.

- **Schedule**: scroll up and down in the day, use the arrows to change day, press the date to get back, and tap a lesson to open it in the app.
- **Not coming tomorrow**: blue means you're coming and shows when the alarm rings. Orange means the alarm is off. Tap to switch.

### Good to know

- The alarm rings with the phone's own alarm volume, also when the phone is on silent. You can give it its own volume under **Advanced**.
- The alarm works without internet. It then follows the last schedule that was fetched.
- If a lesson you skipped is moved to another time, it counts again, so you aren't left sleeping because of an old choice. Skip it again if you still aren't going.
- If you snooze but get up anyway, press **Turn off** on the notification to stop it from ringing again.
- If you change your Unilogin password, the app notifies you that you have to log in again.

### Building the app yourself

You need [Node.js](https://nodejs.org) 22, JDK 17 and [Android Studio](https://developer.android.com/studio) (for the Android SDK).

```
git clone https://github.com/TheMostOrganizationOfAllTime/Studieplus-schedule-reader
cd Studieplus-schedule-reader/clients/Android
npm install
npx expo run:android --variant release
```

The last command builds the app and installs it on the phone that is connected with USB debugging turned on. The APK ends up in `android/app/build/outputs/apk/release`. Expo Go can't run the app, because the alarm and the widgets are native code.

While developing, use `npx expo run:android` instead, which reloads when you change something.

To publish a release, push a tag. GitHub then builds the APK and attaches it:

```
git tag v1.0.0
git push origin v1.0.0
```

## Setup guide for host

Only needed for the class server. The computer must be on all the time, and be reachable from the phones that use it.

1. Download the project and run this in its folder:

   ```
   npm install
   npx playwright install chromium
   ```

2. Create `server/config.json` with your own information. The file is ignored by git, but the password in it is not encrypted, so keep others away from the computer:

   ```json
   {
     "username": "your UniLogin username",
     "password": "your UniLogin password",
     "instnr": "281075",
     "minRoomId": 0,
     "maxRoomId": 0,
     "minTeacherId": 0,
     "maxTeacherId": 0
   }
   ```

   `instnr` is the institution number (281075 is Aarhus Tech). The rest are the lowest and highest IDs of the rooms and teachers at your school.

3. Log in. This adds the session to `config.json`:

   ```
   npm run login
   ```

4. Find the teachers, which the server needs to check a schedule right before an alarm:

   ```
   npm start -- --filterTeachers
   ```

5. Start the server. The first start takes a while, because it goes through every room:

   ```
   TZ=Europe/Copenhagen npx tsx server/server.ts
   ```

The server listens on port 3000. It has no login of its own, and `/api/student` without a class shows **your** personal schedule to anyone who can reach it. Set `ALLOWSHOWINGPERSONALSCHEDULE` to `false` in `server/server.ts` to turn that off.

`npm start -- --help` shows how to read schedules in the terminal.

## How it works

- `lib` is shared by the server and the app. `apiCore.ts` and `decoder.ts` fetch and read a schedule, and `wake.ts` decides which lessons count, when to wake you and what to notify you about.
- `clients/Android/src` is the app, written in React Native with Expo. `lib/sync.ts` turns the schedule and the settings into a plan.
- `clients/Android/modules/alarm-engine` is the native part. It follows the last plan it was given, so the alarm rings even if the rest of the app isn't running.

Run the tests with `npm test`.
