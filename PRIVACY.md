# Privacy policy

Clips is this repository's software, run by one person on their own server, for their own cameras. It is not a public service, and nobody else is asked to sign in to it.

**What it uses.** With the owner's permission, it reads their Google Nest cameras: the list of devices, recorded events and video. This data is only used to save the owner's clips and show them to the owner.

**Where it goes.** Clips are sent to a Telegram channel chosen by the owner. The owner's server keeps the sign-in tokens, an index of the clips with any bookmarks and their names, thumbnails and a cache of recent videos. It also keeps when each camera was on, off or offline, for as long as clips are kept. When the owner talks through a camera, their voice goes from their browser to Google, which plays it on the camera, and Clips keeps no copy. The microphone is only on meanwhile. The web app is reached through the owner's private Tailscale network. Camera data is not sold, used for advertising, or shared with anyone else.

**How long it is kept.** Clips stay in the Telegram channel until they are deleted there or in the app, or until they reach the age limit set in the app or the channel's own auto-delete timer. Deleting a clip in the app also removes it from the server and from the browsers that played it. For a week, the server remembers when that clip was recorded, so that it isn't saved again. Google keeps its own copy for as long as its service says. The video cache has a size limit, and older videos are removed from it.

**Removing access.** The owner can remove the sign-in given to Clips at any time on [Google's third-party connections page](https://myaccount.google.com/connections). The clip sync uses a separate token, described in the [README](README.md#set-up), which stays on the server until the owner deletes it. The owner can also delete the server's data.

**Other copies.** Anyone who runs their own copy of this software is responsible for the data it handles.

Questions can be asked in the [repository's issues](https://github.com/BSoDium/Google-Nest-Telegram-sync/issues).
