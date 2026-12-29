# ComixWrap

A small iPad and iPhone app (iOS/iPadOS 16 or later) that shows comix.li full screen. It is an unofficial wrapper for personal use, not made by the site.

## What it does

- Opens the site full screen and reopens the last page you were on.
- Turns manga pages like paper, following your finger.
- Remembers your page in every chapter and shows what you are reading on a shelf on the home page.
- Saves chapters on the iPad to read without a connection.
- Replaces the site's search with a faster, larger one.
- Hides the invisible link that turns taps into pop-ups, and blocks jumps to other sites. A notice lets you open a blocked link in your browser.
- While browsing, swipe from the left or right edge to go back or forward, and pull down to reload.
- With a keyboard: Cmd-R reloads, Cmd-[ goes back, Cmd-] goes forward.
- If the site moves, you can change the address without rebuilding (see below).

## Controls

**While browsing**, a bar along the bottom has Back, Forward, Home, Browse, Search, Library, Continue and Reload. Continue returns to the last chapter and page you were reading.

**While reading:**

- Swipe to turn the page like paper, or tap the left or right side. Manga turns right to left, everything else left to right.
- **Page flip** at the top switches between turning pages and scrolling. Manga starts with page turning, and Korean and Chinese webtoons start with scrolling. Your choice is remembered for each kind.
- Tap the middle to show or hide the controls. They also hide when you scroll on.
- Drag the slider at the bottom to jump to a page.
- Tap the chapter number at the top for the chapter catalogue, which shows what you have read.
- Your page in every chapter is saved, so closing the app or the chapter never loses your place.
- The end of a chapter shows one large button for the next chapter.
- Auto scrolls for you. Tap the middle, then Pause, to stop it.

## Search

Results appear as you type, with the closest titles first. You can narrow them by type, status and genre. If nothing matches, it tries a looser search and says so. It follows the site's own content settings.

## Library and downloads

- **Reading** lists every title you have started, with your page and how many chapters are ahead of it.
- To save a chapter, tap **Save** while reading, or use the buttons in a title's chapter list. **Save** can also take the next 5 or 20 chapters.
- **Downloaded** opens saved chapters without a connection. Tap **Edit** to delete them.
- If a page can't load and that chapter is saved, the saved copy opens instead.
- Saving runs while the app is on screen and carries on the next time you open it.
- Saved chapters have the same controls, but no zoom.
- If you are signed in to the site, saving a chapter may count as reading it there.
- Deleting the app, or its container in LiveContainer, deletes the downloads.

The site's ads, share buttons, comments and reviews are hidden.

"Continue with Google" does not work, because Google blocks sign-in inside wrapper apps. Use an email or username and password. Downloading other files from the site is not supported.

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
