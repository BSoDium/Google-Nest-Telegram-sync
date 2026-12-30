# Clips for Google Nest cameras

Nest cameras without a subscription only keep their recordings for a few hours. Clips runs on a computer that stays on, and sends each recording to a private Telegram channel, where it stays.

You can also add:

- **A web app**, to browse the clips as a timeline on your phone or computer.
- **Live view**, to watch the camera from that app, and talk through it.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/app-dark.webp">
  <img src="docs/app-light.webp" alt="The web app on a computer and on a phone: the timeline of the day beside a clip from the living room" width="100%">
</picture>

## What you need

- A Nest camera that shows up in the Google Home app
- [Docker](https://docs.docker.com/get-started/get-docker/) with Docker Compose 2.24 or later, on a computer that stays on
- A Telegram account
- For the web app: [Tailscale](https://tailscale.com/download), free for personal use
- For live view with several cameras: a one-time US$5 fee to Google

## Set up

```bash
git clone https://github.com/BSoDium/Google-Nest-Telegram-sync.git
cd Google-Nest-Telegram-sync
docker compose run --rm setup
```

The setup asks for one thing at a time, tells you where to find it, and checks that it works. Then start Clips:

```bash
docker compose up -d
docker compose logs -f
```

The log lists the cameras it found. New recordings are sent within a few minutes. An event longer than a minute arrives as several clips in a row, which the web app shows as one.

> [!WARNING]
> Google has no official access to recordings, so Clips signs in the way an Android phone does. Google may send you a security alert about it. The sign-in is saved in `.env` and gives broad access to your Google account, so keep that file private.

## Open the web app

If you set up the web app, share it with your own devices through Tailscale, then open the address this prints on your phone and add it to your home screen:

```bash
tailscale serve --bg 4757
```

> [!WARNING]
> Only use Tailscale Serve. Clips relies on it to know who is asking, so anyone who reaches the port another way could get in. Don't use Tailscale Funnel, and don't open the port on your network.

On a computer, Chrome and Edge can install it from the address bar. The arrow in the installed app's title bar moves the app's own buttons up beside the window buttons.

How long clips are kept, their quality and the size of the video cache are in the app's settings.

With one camera, live view works right away. With several, follow [this guide](docs/live-view.md).

## Everyday use

| To | Run |
| --- | --- |
| Change a setting, or sign in again | `docker compose run --rm setup`, then `docker compose up -d` |
| Update | `git pull && docker compose pull && docker compose up -d` |
| See what it is doing | `docker compose logs -f` |
| Stop it | `docker compose down` |

All the settings are described in [`.env.example`](.env.example).

## If something is wrong

- **No camera found:** sign in with the account that sees the camera in the Google Home app.
- **Google refused the sign-in:** run the setup again, and say yes to changing the Google account.
- **The bot can't post:** make it an administrator of the channel.
- **The web app says it is only available to its owner:** the Tailscale login you gave has to be the one on the [Tailscale users page](https://login.tailscale.com/admin/users).

Otherwise, [open an issue](https://github.com/BSoDium/Google-Nest-Telegram-sync/issues). Remove tokens and email addresses from any log you paste.

## Development

The Python code at the root sends the clips, `gallery/` is the web app's server, and `web/` is the web app (React). The repository has a dev container for VS Code.

```bash
pip install -r requirements-dev.txt && pytest
cd web && npm ci && npm test
```

The Python packages are pinned. To change or update them, edit `requirements.in` and run `uv pip compile --universal --python-version 3.13 --generate-hashes requirements.in -o requirements.txt`. Do the same for `requirements-dev`.

To run your own changes, use `docker compose up -d --build`.

## Credits

A fork of [google-nest-telegram-sync](https://github.com/TamirMa/google-nest-telegram-sync) by [@TamirMa](https://github.com/TamirMa), built on [glocaltokens](https://github.com/leikoilja/glocaltokens). The sample footage in the pictures is made from free [Pexels](https://www.pexels.com) photos. The glass controls are from [Liquid Glass UI](https://github.com/bilalgursen/liquid-glass) (MIT). See also the [privacy policy](PRIVACY.md).
