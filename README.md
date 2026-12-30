# Aurizna Snooker Lounge

An Android app and web version. It works without internet, and phones can share records through Firebase.

## Get the APK
1. Put this folder in a **private** GitHub repository.
2. Open **Actions → Build APK**. Press **Run workflow**.
3. When it finishes, download **Aurizna-Snooker-Lounge-APK**, unzip it and install `app-debug.apk` on the phone
   (Android asks you to allow installing from this source).

On your own computer instead: Node 22, Java 21 and Android Studio, then `npm ci && npm run apk`.

## Building an APK
A push does not build one. Run **Build APK** under Actions, or put `[apk]` in the commit message.

## Versions
The sign-in screen and Settings show the version, and the APK file is named after it. For each new release, raise `version` in `package.json` (`npm version minor --no-git-tag-version`). The build number rises by itself.

- 1.0: first app
- 1.1: two phones share records
- 1.2: version shown in the app and in the APK name
- 1.3: web version, basic validations, remember me
- 1.4: shared records moved to Firebase, the day ends only when closed, forgot PIN, remember name and PIN

## Web version
Import the repository in Netlify; `netlify.toml` has the settings. Every push updates the site. A commit marked `[skip ci]` does not.

## First sign in
| Name | PIN |
|---|---|
| Owner | 1234 |
| Imran (employee) | 1111 |

Change both PINs before real use (Settings, and Employees). Then check rates, tables, opening cash and canteen stock.

## Shared records (Firebase)
Once, in the Firebase console:
1. **Firestore Database > Rules**: replace everything with `firestore.rules` and press **Publish**.
2. **Authentication > Sign-in method**: enable Email/Password, and add one user under **Users**.
3. **Authentication > Settings > User actions**: turn off "Enable create (sign-up)".

Then connect the phone whose records you want to keep **first**: on its sign-in screen press **Connect to shared records**,
enter that email and password, and press **Upload**. The first account to do this owns the database. Connect the other phones the same way.

Each record is saved on its own, and only changes are sent and received. Without internet a phone keeps working and sends later.
If two phones change the same thing, the first wins and the other change is listed under **Needs review** on the owner's dashboard.
A newly connected phone downloads open items and about 40 days of history; Reports offers to load older records.
Owner phones save one backup a day in Documents/Aurizna (last 7 kept). Employee limits and PINs are checked by the app, not by the database.

## Not in this version
- Thermal printer printing. Bills can be shared as text.

## Rules assumed, please confirm
Century: the person ending it chooses who pays (one or split). Employee credit limit Rs. 2,000. Auto sign-out after 5 minutes.
Advance frames go to a friend only with the owner. Short game warning: under 3 minutes.

## The test signing key
`android/app/aurizna-test.keystore` lets new builds update the installed app. Keep the repository private.
A Play Store release needs a new key that is kept out of the repository.

## Code
`lib/engine.ts` billing rules, `lib/reminders.ts` reminders, `components/` screens. `npm test` checks the rules.
