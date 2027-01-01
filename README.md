# Studieassistent

> **Unofficial.** This project is not made by, approved by or associated with Studie+ or IST, the company behind it. "Studie+" is only used to say what the app works with.

An alarm clock that reads your schedule from Studie+ and sets itself, so you never again have to do it yourself and are never woken too late or too early.

The repository has two parts:

- **The app** (`app`, also for iPhone) shows your schedule, wakes you in time for your first lesson and tells you about homework. With your own Unilogin it needs nothing else.
- **The class server** (`server`) is for people who don't want to type their Unilogin into an app. One person [hosts it](#hosting-the-class-server), and everyone else only tells the app which classes they are in.

## What the app does

- Sets an alarm for the first lesson of every day, and checks the schedule again before it rings in case something was moved or cancelled.
- Shows the schedule in the colors of Studie+: **blue** has homework, **green** has a note, **yellow** has neither. Tap a lesson for the details.
- Lets you skip a single lesson (hold it), or always ignore a subject, teacher or room. Skipped lessons are faded and crossed out.
- Has a **Not coming** button for sick days. It turns off the next alarm and turns itself back on afterwards. If you turn it on, it also asks which reason for absence to register in Studie+. Only with your own Unilogin.
- Notifies you of the homework for the next school day when your last lesson is over, and of your first lesson when the alarm rings.
- Shows your assignments, with deadlines, descriptions, grades and files. You can create, join and leave groups, and upload, rename and delete your files. Handing in has to be done in Studie+ for now. Only with your own Unilogin.
- Notifies you when you are invited to a group, with a button to join it. If you turn it on, it also tells you when an assignment has been evaluated, and a notification counts down to each deadline, earlier for assignments with more student time. The app looks for news every other hour, or as often as you choose.
- Has two home screen widgets: the schedule, and the Not coming button.
- Has a dark mode for the app and its widgets. It is off until you turn it on in the settings.
- Speaks English and Danish. It starts in the language of your phone, and you can change it on the first screen or at the bottom of the settings. What your teachers write stays as it is.

### Login or class server?

|                     | Your own Unilogin          | Class server                                                      |
| ------------------- | -------------------------- | ----------------------------------------------------------------- |
| Schedule            | Exactly yours              | Put together from your classes, so it can be slightly off          |
| Checked before the alarm | Yes                   | Yes, the server then compares its copy with Studie+               |
| Weeks               | Any, past and future       | This week and the next. Past days only if you choose to save them |
| Assignments         | Yes                        | No                                                                |
| Your password       | Stored encrypted on the phone | Not needed                                                     |

You should **never _EVER_** type your password into a program that asks for it unless you trust it and understand what it does with it. This app only sends it to Unilogin's own pages, over https. You can check that yourself in [`unilogin.ts`](app/src/lib/unilogin.ts).

### Android or iPhone?

Both run the same app, with the same screens and the same settings. A few things differ because Apple decides them:

|                     | Android                    | iPhone                                                            |
| ------------------- | -------------------------- | ----------------------------------------------------------------- |
| Needs               | Android 7                  | iOS 26                                                            |
| Check before the alarm | At the exact time       | When iOS allows it, usually in the hours before. It can be left out |
| The alarm           | Own screen, fades in, own volume, vibration and time limit can be set | Apple's own alarm screen. Rings at the ringtone volume until you react. You choose the sound and the snooze time |
| Schedule widget     | Scrolls                    | Fits the whole day, because widgets can't scroll                  |
| Adding widgets      | From the app's settings    | From the home screen                                              |
| Installing          | Once                       | Has to be renewed every 7 days, see below                         |

## Installing on Android

You need a phone with Android 7 or newer.

1. Open the [releases page](https://github.com/TheMostOrganizationOfAllTime/Studieplus-schedule-reader/releases) on your phone and download `studieassistent.apk` from the newest release. If there is no release yet, [build the app yourself](#building-the-app-yourself).
2. Open the downloaded file. Android asks if your browser may install apps. Allow it, go back, and press **Install**. If Play Protect warns that it doesn't know the app, choose to install it anyway. The warning is there because the app isn't from the Play Store.
3. Open **Studieassistent** and choose where your schedule comes from:
   - **My Unilogin**: type your username and password, and press **Log in**. It can take up to a minute.
   - **Class server**: type the address you got from whoever hosts it, for example `http://192.168.1.5:3000`, and add every class you are in.
4. Set how long you need for getting ready and for getting to school.
5. If a box called **Make sure the alarm works** is shown, press each button in it. Without these permissions Android can stop the alarm.
6. Press **Try the alarm** once, so you know what it sounds like and that it is loud enough.

When a new version comes out, the settings show **Update to …** at the top. The first time, Android asks whether the app may install updates. Under **Advanced** you can let the app update itself instead, only on Wi-Fi unless you turn that off. It then waits until you aren't using it and no alarm is planned for the next hour. Android 11 and older ask you every time.

Some phones (Xiaomi, Huawei, OnePlus, Oppo and Samsung among others) stop apps in the background on their own. Search for your phone on [dontkillmyapp.com](https://dontkillmyapp.com) if the alarm or the widgets stop updating.

## Installing on iPhone

You need an iPhone with iOS 26 or newer, a computer (Windows, Mac or Linux) and an Apple ID.

Apple only lets apps from the App Store be installed directly. Everything else has to be signed with someone's own Apple ID, and with a free one the signature lasts **7 days**. After that the app doesn't open until it is renewed, so **keep another alarm on** until you know that the renewing works. [SideStore](https://sidestore.io) does it on the phone itself:

1. On the iPhone, install **LocalDevVPN** from the App Store, open it and press **Connect**. SideStore needs it to talk to the phone it is on.
2. On the computer, install [iloader](https://github.com/nab138/iloader). It is a third party program that asks for your Apple ID. If you'd rather not use your own, make a new one for this. On Windows you also need iTunes from Apple's website, and on Linux `usbmuxd`.
3. Connect the iPhone with a cable, press **Trust** on it, log in to iloader with the Apple ID, and install **SideStore**.
4. On the iPhone, open **Settings > General > VPN & Device Management** and trust the Apple ID. Then turn on **Settings > Privacy & Security > Developer Mode** and let the phone restart.
5. Open SideStore and log in with the same Apple ID.
6. Download `studieassistent.ipa` from the [releases page](https://github.com/TheMostOrganizationOfAllTime/Studieplus-schedule-reader/releases) on the iPhone. In SideStore, open **My Apps**, press **+** and choose the file. If it asks about app extensions, **keep** them. They are the widgets.
7. Open **Studieassistent** and follow steps 3 to 6 [for Android](#installing-on-android). The box called **Make sure the alarm works** asks for alarms and notifications.

SideStore renews the app in the background when it can. Open it now and then, with LocalDevVPN connected, and press **Refresh All** if there are few days left.

With a paid Apple Developer account the signature lasts a year, and the app can be shared through TestFlight.

## Using the app

### Adding the widgets

On Android, open the settings in the app and press one of the lines under **Home screen widgets**. You can also hold an empty spot on the home screen, choose **Widgets** and find **Studieassistent**.

On iPhone, hold an empty spot on the home screen, tap **Edit** and **Add Widget**, and search for **Studieassistent**.

- **Schedule**: scroll up and down in the day (Android), use the arrows to change day, press the date to get back, and tap a lesson to open it in the app.
- **Not coming tomorrow**: blue means you're coming and shows when the alarm rings. Orange means the alarm is off. Tap to switch. If the app is set to register absence in Studie+, a tap opens the app, where you choose the reason.

### Good to know

- The **Not coming** button is above the schedule when an alarm is planned. **Advanced** has a setting that always shows it.
- **Undo** also takes back the reason for absence that the app registered in Studie+. Reasons you gave in Studie+ yourself are left alone.
- The alarm also rings when the phone is on silent. On Android it uses the phone's alarm volume, or its own if you set one under **Advanced**. On iPhone it uses the ringtone volume.
- The alarm works without internet. It then follows the last schedule that was fetched.
- If a lesson you skipped is moved to another time, it counts again, so you aren't left sleeping because of an old choice. Skip it again if you still aren't going.
- If you snooze but get up anyway, press **Turn off** on the notification (Android) or the countdown on the lock screen (iPhone) to stop it from ringing again.
- On iPhone, don't swipe the app away in the app switcher. iOS then stops checking for changes until you open it again. Alarms that are already set still ring.
- **Log out** in the settings deletes your login, schedule and assignments from the phone. Do that before you give the phone to someone else.
- The app asks GitHub now and then whether there is a new version. Nothing about you is sent along.
- If you change your Unilogin password, the app notifies you that you have to log in again. Until you do, the alarm follows the last schedule that was fetched, which covers this week and the next.
- The schedule is checked at least once a day, also if you remove all the chosen times. If that fails for more than a day, the app notifies you, because it may not know about tomorrow.
- Studie+ can change how it sends the schedule without telling anyone. The app adapts to most changes. If it can't, it tells you, keeps the alarm it had, and never takes an answer it can't read for a day off.

## Building the app yourself

### Android

You need [Node.js](https://nodejs.org) 22, JDK 17 and [Android Studio](https://developer.android.com/studio) (for the Android SDK).

```
git clone https://github.com/TheMostOrganizationOfAllTime/Studieplus-schedule-reader
cd Studieplus-schedule-reader/app
npm install
npx expo run:android --variant release
```

The last command builds the app and installs it on the phone that is connected with USB debugging turned on. The APK ends up in `android/app/build/outputs/apk/release`. Expo Go can't run the app, because the alarm and the widgets are native code.

### iPhone

You need a Mac with Xcode 26 and [CocoaPods](https://cocoapods.org).

```
npm install
npx expo prebuild --platform ios
open ios/Studieassistent.xcworkspace
```

In Xcode, choose your own team under **Signing & Capabilities** for both `Studieassistent` and `AlarmWidgets`. Xcode may ask you to change the bundle identifiers and the app group to something of your own. Then press **Run** with your iPhone connected.

Without a Mac, let GitHub build it: every run of the **iOS app** workflow has an IPA attached.

### Developing and releasing

While developing, use `npx expo run:android` or `npx expo run:ios` instead, which reloads when you change something.

To publish a release, push a tag. GitHub then builds the APK, the IPA and the Docker image of the server, and makes a release with them:

```
git tag v1.0.0
git push origin v1.0.0
```

The app gets the version of the tag, and compares it with the newest release to see if there is an update. **What's new** in the app opens the page of the release, so write there what has changed. The APK of a pull request can be tried before you release it, because it is signed with the same key.

### The key that releases are signed with

Android only installs an update if it is signed with the same key as the app that is already there. Make the key once, on your own computer (`keytool` comes with the JDK, and it asks you to choose a password, which can only have the letters a-z, A-Z and digits):

```
keytool -genkeypair -keystore studieassistent.jks -alias studieplus -keyalg RSA -keysize 4096 -validity 20000 -dname "CN=Studieassistent"
base64 -w0 studieassistent.jks
```

Then add two secrets to the repository on GitHub, under **Settings > Secrets and variables > Actions**: `ANDROID_KEYSTORE` with the long text that the last command printed, and `ANDROID_KEYSTORE_PASSWORD` with the password.

Keep a copy of the file and the password in a safe place, and never put them in the repository. If you lose them, everyone has to delete the app and install it again to get the next update.

## Hosting the class server

Only needed for the class server. It runs on any computer that is on all the time and that the phones can reach, for example a Raspberry Pi. One person's Unilogin is used to read the schedules of the whole school.

### With Docker

You need [Docker](https://docs.docker.com/engine/install/) with Compose, and a 64-bit system. On a Raspberry Pi that means a Pi 3 or newer with the 64-bit Raspberry Pi OS.

1. Make a folder for it and download [`docker-compose.yml`](https://github.com/TheMostOrganizationOfAllTime/Studieplus-schedule-reader/releases/latest/download/docker-compose.yml) from the newest release:

   ```
   mkdir studieplus && cd studieplus
   curl -LO https://github.com/TheMostOrganizationOfAllTime/Studieplus-schedule-reader/releases/latest/download/docker-compose.yml
   ```

2. Run the setup. It asks for your school and your Unilogin, checks them, and finds the rooms and teachers:

   ```
   docker compose run --rm server npm run setup
   ```

3. Start the server. It also starts by itself when the computer does:

   ```
   docker compose up -d
   ```

Open `http://<address>:3000/api` in the browser of a phone, where `<address>` is the address of the computer (`hostname -I` shows it on a Raspberry Pi). If it says `Succes`, use `http://<address>:3000` in the app. The classes show up once the first round of schedules is fetched, which can take a while.

| To                                   | Run this in the folder                                                 |
| ------------------------------------ | ---------------------------------------------------------------------- |
| See what the server is doing         | `docker compose logs -f`                                               |
| Update to the newest version         | `docker compose pull`, then `docker compose up -d`                     |
| Change your password or school       | Step 2 again, then `docker compose restart`                            |
| Stop the server                      | `docker compose down`                                                  |
| Stop it and delete your login        | `docker compose down --volumes`                                        |

The port, and when the schedules are fetched, can be changed in `docker-compose.yml`. Run `docker compose up -d` afterwards.

### Room and teacher IDs

The setup asks for the lowest and highest IDs of the rooms and teachers at your school. To find an ID, open the schedule of a room or teacher in Studie+ on a computer, press F12, choose **Network** and reload the schedule. Click the request called `skemaservice` and look at what was sent (**Payload** or **Request**): the ID is the number right before `|UDate:|`. Try a few to find the ends. A range that is too wide only makes the setup slower.

### Without Docker

You need [Node.js](https://nodejs.org) 22 or newer. Download the project and run this in its folder:

```
npm install
npx playwright install chromium
npm run setup
TZ=Europe/Copenhagen npm run server
```

### Keep in mind

- Your password is saved without encryption (in Docker's volume, or in `server/config.json`), so keep others away from the computer.
- The server has no login of its own, so anyone who can reach it can see the schedules of all classes. Keep it on your own network, and don't open the port to the internet.
- `/api/student` without a class shows **your** personal schedule. That is off unless you set `ALLOW_PERSONAL_SCHEDULE=true`.
- If Unilogin rejects your password, the server stops logging in, so that your account isn't locked. Run the setup again and restart it.

`npm start -- --help` shows how to read schedules in the terminal. With Docker, put `docker compose run --rm server` in front.

## How it works

- `lib` is shared by the server and the app. `apiCore.ts` and `decoder.ts` fetch and read a schedule, and `wake.ts` decides which lessons count, when to wake you and what to notify you about.
- `app/src` is the app, written in React Native with Expo. `lib/sync.ts` turns the schedule and the settings into a plan.
- `app/modules/alarm-engine` is the native part, in Kotlin for Android and Swift for iPhone. It follows the last plan it was given, so the alarm rings even if the rest of the app isn't running.
- `app/targets/AlarmWidgets` has the iPhone widgets.

### When Studie+ changes its format

Studie+ sends numbers and texts without saying what they are. `lib/knownFormats.ts` has the order of the fields for each type, and each type has a checksum that changes when its fields do. An answer is read in these steps:

1. If all checksums are known, every value is read by its place, and none may be left over.
2. If a checksum is new, the format is read from the public program behind Studie+'s page (`pageProgram.ts`) and compared with the known one, so the fields keep their meaning when others are added, removed or moved.
3. If that fails, `decoder.ts` searches for lessons by their patterns. The user is asked to check the alarm, and the alarm isn't moved later because of it.
4. If there is nothing to find either, it is an error, and the last schedule is kept.

GitHub compares the formats every day and opens an issue when something changed. You can do the same with `npm run formats`, and `npm run formats -- --update` writes the new formats to `knownFormats.ts`. Fields that are new get no name, and only need one if the app uses them. GitHub pauses the daily check when nothing has happened in the repository for 60 days, and it can be turned on again under **Actions**.

The class server reads in the same way. It writes in its log when something changed, and keeps handing out the last schedules it could read for up to 48 hours. After that the app uses its own copy.

What the app sends, such as a reason for absence, doesn't adapt. It fails with an error until the code is changed.

### Languages and tests

To add a language, translate `src/i18n/en.ts` and add it to `languages.ts` next to it. The native parts have a few texts of their own: `android/src/main/res/values/strings.xml` and `ios/Core/Sources/Texts.swift` in `alarm-engine`, and `languages/en.json` for what the iPhone itself asks.

Run the tests with `npm test`. The native parts have their own, which GitHub runs for every pull request.
