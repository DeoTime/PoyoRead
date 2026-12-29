# ComixWrap

A small iPad and iPhone app (iOS/iPadOS 16 or later) that shows comix.li full screen. It is an unofficial wrapper for personal use, not made by the site.

## What it does

- Opens the site full screen and reopens the last page you were on.
- Turns manga pages like paper, following your finger.
- Remembers your page in every chapter and shows what you are reading on a shelf on the home page.
- Saves chapters on the iPad to read without a connection.
- Replaces the site's search with one that uses Google, so typos and descriptions work.
- Hides the invisible link that turns taps into pop-ups, and blocks jumps to other sites. A notice lets you open a blocked link in your browser.
- While browsing, swipe from the left or right edge to go back or forward, and pull down to reload.
- With a keyboard: Cmd-R reloads, Cmd-[ goes back, Cmd-] goes forward.
- If the site moves, you can change the address without rebuilding (see below).
- Tells you when a new version is out and has LiveContainer install it (see below).

## Controls

**While browsing**, a bar along the bottom has Back, Forward, Home, Browse, Search, Library, Continue and Reload. Continue returns to the last chapter and page you were reading.

**While reading:**

- Swipe to turn the page like paper, or tap the left or right side. Manga turns right to left, everything else left to right.
- **Page flip** at the top switches between turning pages and scrolling. Manga starts with page turning, and Korean and Chinese webtoons start with scrolling. Your choice is remembered for each kind.
- Tap the middle to show or hide the controls. They also hide when you scroll on, and stay hidden when a chapter opens.
- When turning pages, pinch in or tap **Smaller** to shrink the page below the size of the screen, down to half. Pinch out or tap **Larger** to bring it back. The size is remembered.
- Drag the slider at the bottom to jump to a page.
- Tap the chapter number at the top for the chapter catalogue, which shows what you have read.
- Your page in every chapter is saved, so closing the app or the chapter never loses your place.
- The end of a chapter shows one large button for the next chapter. Turning the page once more goes there too.
- A finished chapter leads on to the next one in Continue and on the shelf.
- Auto scrolls for you. Tap the middle, then Pause, to stop it.

## Search

Results appear when you pause typing, or press Return.

- Google finds the titles, limited to the site. Covers and details come from the site.
- AniList recognises titles by their other names, such as Shingeki no Kyojin for Attack on Titan.
- The site's own search adds titles with the same words. It also takes over, and says so, if Google doesn't answer or finds nothing.
- You can narrow results by type, status and genre. Choosing another order uses the site's own search.
- It follows the site's own content settings.

What you type is sent to Google and AniList.

## Library and downloads

- **Reading** lists every title you have started, with your page and how many chapters are ahead of it.
- To save a chapter, tap **Save** while reading, or use the buttons in a title's chapter list. **Save** can also take the next 5 or 20 chapters.
- **Downloaded** opens saved chapters without a connection. Tap **Edit** to delete them. You can undo a delete for a few seconds, but not **Delete all**.
- If a page can't load and that chapter is saved, the saved copy opens instead.
- Saving runs while the app is on screen and carries on the next time you open it. The iPad stays awake meanwhile.
- If a chapter can't be saved, the ones after it still are. **Downloaded** says what went wrong and has **Try again**.
- Saved chapters have the same controls, but can't be zoomed in. Their page size is remembered separately.
- If you are signed in to the site, saving a chapter may count as reading it there.
- Deleting the app, or its container in LiveContainer, deletes the downloads.

The site's ads, share buttons, comments and reviews are hidden.

"Continue with Google" does not work, because Google blocks sign-in inside wrapper apps. Use an email or username and password. Downloading other files from the site is not supported.

## Get the IPA

Download `ComixWrap.ipa` from the [latest release](https://github.com/DeoTime/comix-wrapper/releases/latest).

GitHub builds the app on a Mac and publishes a release after every push to `master`, unless only this README changed. The release text comes from `RELEASE_NOTES.md`. Pushes to other branches are built but not released. Their IPA is under Artifacts in the **Actions** tab.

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
