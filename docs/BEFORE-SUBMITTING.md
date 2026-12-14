# Before submitting to the App Store

Blocking items. Each one is a thing that is deliberately set for development and
must be changed back before a build goes to App Store Connect.

## 1. The native app is pointed at the live website — PUT THIS BACK

`capacitor.config.json` currently contains:

```json
"server": { "url": "https://dayahead.app", "cleartext": false }
```

**Why it's there:** without it the iOS app runs a copy of the web app baked in
at Xcode build time, so no web deploy ever reaches the phone and every change
needs a rebuild with the phone plugged in. Pointing at the live site means a
push to `main` reaches the phone a minute later, which is the only way to
actually live with a change on the device.

**Why it must come out:** with `server.url` set, the app is a window onto a
website. It won't start without a connection, and App Review reads a pure
remote-URL wrapper as failing Guideline 4.2 (Minimum Functionality). The push
notifications and the widget argue against that reading, but it is not a fight
worth having at submission.

**To put it back:**

1. Delete the whole `server` block from `capacitor.config.json`.
2. `npm run build`
3. `npx cap sync ios`
4. Rebuild in Xcode and confirm the app still opens in airplane mode.

**Also note:** with `server.url` set the app runs on the `https://dayahead.app`
origin instead of `capacitor://localhost`. They have separate storage, so
signing in happens once per origin — and removing the block will ask for a
sign-in again.
