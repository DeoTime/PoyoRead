# ComixWrap

A small iPad and iPhone app (iOS/iPadOS 16 or later) that shows comix.li full screen. It is an unofficial wrapper for personal use, not made by the site.

## What it does

- Opens the site full screen and reopens the last page you were on.
- Hides the invisible link that turns taps into pop-ups, and blocks jumps to other sites. A notice lets you open a blocked link in your browser.
- Swipe from the left or right edge to go back or forward. Pull down to reload.
- With a keyboard: Cmd-R reloads, Cmd-[ goes back, Cmd-] goes forward.
- If the site moves, you can change the address without rebuilding (see below).
- Tells you when a new version is out and has LiveContainer install it (see below).

"Continue with Google" does not work, because Google blocks sign-in inside wrapper apps. Use an email or username and password. File downloads are not supported.

## Get the IPA

Download `ComixWrap.ipa` from the [latest release](https://github.com/DeoTime/comix-wrapper/releases/latest).

GitHub builds the app on a Mac and publishes a release after every push to `main`, unless only this README changed. Pushes to other branches are built but not released. Their IPA is under Artifacts in the **Actions** tab.

## Install it in LiveContainer

1. Save `ComixWrap.ipa` to the Files app on your iPad.
2. In LiveContainer, tap **+** and choose the file.
3. Tap the app to run it.

The IPA is unsigned. LiveContainer signs it with its own certificate, so this app does not use one of your free app slots or need its own weekly reinstall. LiveContainer itself still has to be refreshed as usual.

## Updates

The app looks for a new release every time it starts, and at most once an hour when you switch back to it. When there is one, a message pops up:

1. Tap **Update**. LiveContainer asks if it may open a web page and close the app. Tap **OK**.
2. LiveContainer restarts and downloads the new version.
3. When it says the app already exists, pick `com.comixwrap.app.app` to replace it. Your sign-in and settings are kept. **Install as new** would add a second, empty copy.

**Later** hides the message until the app next starts, or for a day if you leave it running. Installing this way needs LiveContainer 3.7 or later. Outside LiveContainer, **Update** opens the release page instead.

Version 1.0 can't update itself, so install the first release after it by hand.

## Change the site address

In LiveContainer, hold the app, open its settings, pick its container and open the preferences. Edit **Address**, press Return, and restart the app.
