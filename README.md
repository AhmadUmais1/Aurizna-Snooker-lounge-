# Aurizna Snooker Lounge

Version 1: an Android app for one phone or tablet. Records are stored on that device and it works without internet.

## Get the APK
1. Put this folder in a **private** GitHub repository.
2. Open **Actions → Build APK**. It runs on every push, or press **Run workflow**.
3. When it finishes, download **Aurizna-Snooker-Lounge-APK**, unzip it and install `app-debug.apk` on the phone
   (Android asks you to allow installing from this source).

On your own computer instead: Node 22, Java 21 and Android Studio, then `npm ci && npm run apk`.

## First sign in
| Name | PIN |
|---|---|
| Owner | 1234 |
| Imran (employee) | 1111 |

Change both PINs before real use (Settings, and Employees). Then check rates, tables, opening cash and canteen stock.

## Not in this version
- Syncing between phones, and the web version seeing the same records (needs the server, planned with Supabase).
- Thermal printer printing. Bills can be shared as text.

## Rules assumed, please confirm
Century: the person ending it chooses who pays (one or split). Employee credit limit Rs. 2,000. Auto sign-out after 5 minutes.
Advance frames go to a friend only with the owner. Short game warning: under 3 minutes.

## The test signing key
`android/app/aurizna-test.keystore` lets new builds update the installed app. Keep the repository private.
A Play Store release needs a new key that is kept out of the repository.

## Code
`lib/engine.ts` billing rules, `lib/reminders.ts` reminders, `components/` screens. `npm test` checks the rules.
