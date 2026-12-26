# Aurizna Snooker Lounge

Version 1: an Android app for one phone or tablet. Records are stored on that device and it works without internet.

## Get the APK
1. Put this folder in a **private** GitHub repository.
2. Open **Actions → Build APK**. It runs on every push, or press **Run workflow**.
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

## Web version
Import the repository in Netlify; `netlify.toml` has the settings. Every push updates the site. A commit marked `[skip ci]` does not.

## First sign in
| Name | PIN |
|---|---|
| Owner | 1234 |
| Imran (employee) | 1111 |

Change both PINs before real use (Settings, and Employees). Then check rates, tables, opening cash and canteen stock.

## Two phones, same records
1. In Supabase, open **SQL Editor**, paste all of `supabase/setup.sql`, and press **Run** (once).
2. Install the new APK on both phones.
3. On the phone whose records you want to keep: sign in as owner, **Settings > Shared records**, choose a club code (10+ characters), **Upload this phone's records**.
4. On the other phone: on the sign-in screen, **Connect to shared records**, type the same club code.

Without internet a phone keeps working and sends its changes later. If both phones changed the same thing, the first one saved wins and the other phone is told to do it again.

Anyone with the club code gets all records, including PINs. Employee limits are checked by the app, not by the database.

## Not in this version
- The web version seeing the same records.
- Thermal printer printing. Bills can be shared as text.

## Rules assumed, please confirm
Century: the person ending it chooses who pays (one or split). Employee credit limit Rs. 2,000. Auto sign-out after 5 minutes.
Advance frames go to a friend only with the owner. Short game warning: under 3 minutes.

## The test signing key
`android/app/aurizna-test.keystore` lets new builds update the installed app. Keep the repository private.
A Play Store release needs a new key that is kept out of the repository.

## Code
`lib/engine.ts` billing rules, `lib/reminders.ts` reminders, `components/` screens. `npm test` checks the rules.
