# ComixWrap

A small iPad and iPhone app (iOS/iPadOS 16 or later) that shows comix.li full screen. It is an unofficial wrapper for personal use, not made by the site.

## What it does

- Opens the site full screen and reopens the last page you were on.
- Hides the invisible link that turns taps into pop-ups, and blocks jumps to other sites. A notice lets you open a blocked link in your browser.
- Swipe from the left or right edge to go back or forward. Pull down to reload.
- With a keyboard: Cmd-R reloads, Cmd-[ goes back, Cmd-] goes forward.
- If the site moves, you can change the address without rebuilding (see below).

"Continue with Google" does not work, because Google blocks sign-in inside wrapper apps. Use an email or username and password. File downloads are not supported.

## Get the IPA

GitHub builds the app on a Mac after every push.

1. Open the repository's **Actions** tab and pick the latest finished **Build iPad app** run.
2. Download **ComixWrap** under Artifacts (you need to be signed in to GitHub).
3. Unzip it to get `ComixWrap.ipa`.

## Install it in LiveContainer

1. Save `ComixWrap.ipa` to the Files app on your iPad.
2. In LiveContainer, tap **+** and choose the file.
3. Tap the app to run it.

The IPA is unsigned. LiveContainer signs it with its own certificate, so this app does not use one of your free app slots or need its own weekly reinstall. LiveContainer itself still has to be refreshed as usual.

## Change the site address

In LiveContainer, hold the app, open its settings, pick its container and open the preferences. Edit **Address**, press Return, and restart the app.
