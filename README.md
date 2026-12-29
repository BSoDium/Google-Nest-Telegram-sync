# Google Nest camera clips - Telegram channel sync

This project is a fork of [@TamirMa's repository](https://github.com/TamirMa/google-nest-telegram-sync), implementing support for Python 3.13, fixing scheduling bugs, and exposing the timezone as a configuration option. It features a fully containerized architecture with Docker/Docker Compose support and async/await-based processing.

## Features

- **Google Home Integration**: Get list of Google Nest camera devices through HomeGraph API
- **Event Monitoring**: Retrieve recent Google Nest camera events with automatic polling
- **Video Management**: Download full-quality Google Nest video clips with metadata extraction
- **Telegram Sync**: Automatically send clips to Telegram channels with proper formatting
- **Multi-Device Support**: Monitor and sync clips from multiple Nest camera devices simultaneously
- **Containerized**: Complete Docker/Docker Compose setup with production and development configurations
- **Timezone Support**: Configurable timezone for event timestamps with automatic localization
- **Async Architecture**: Non-blocking async/await-based event loop for efficient resource usage
- **Event Deduplication**: Intelligent tracking to prevent duplicate clips from being sent
- **Video Metadata**: Automatic extraction of video dimensions and duration using FFmpeg for proper playback
- **Comprehensive Logging**: Detailed logging for monitoring and debugging
- **Multi-Service Authentication**: Custom Google authentication handler supporting multiple service tokens

## Installation & Usage

### Quick Start with Docker (Recommended)

The easiest way to run this application is using Docker Compose:

1. Create a `.env` file in the root directory with your configuration (see [Configuration](#configuration) section below)

2. Run with Docker Compose:
   ```bash
   docker compose up -d
   ```

The application will start in the background and begin syncing clips automatically. Check logs with:
   ```bash
   docker compose logs -f nest-telegram-sync
   ```

### Manual Setup

If you prefer to run without Docker:

- Install the required dependencies:
  ```bash
    pip install -r requirements.txt
  ```

- Get a Google "Master Token", using the [ha-google-home_get-token](https://hub.docker.com/r/breph/ha-google-home_get-token) docker image.

  ```bash
    docker run --rm -it breph/ha-google-home_get-token
  ```
> [!TIP]  
> The image will prompt you to provide an app password, which you can retrieve by creating a new app on your [Google account app passwords page](https://myaccount.google.com/apppasswords).

> [!WARNING]  
> The app password is NOT your Google account's password. It is a unique password generated for the app you are creating.

## Configuration

Create a `.env` file in the root directory with the following configuration:

```dotenv
# Google Nest API Credentials
GOOGLE_MASTER_TOKEN="aas_..."              # Master token from ha-google-home_get-token
GOOGLE_USERNAME="youremailaddress@gmail.com"

# Telegram Configuration
TELEGRAM_BOT_TOKEN="token..."              # Bot token from @BotFather
TELEGRAM_CHANNEL_ID="-100..."              # Channel ID (use @username_to_id_bot for private channels)

# Application Settings
TIMEZONE="US/Central"                      # Timezone for event timestamps (optional, defaults to Europe/Paris)
```

### Getting Your Credentials

**Google Master Token:**
Generate using the [ha-google-home_get-token](https://hub.docker.com/r/breph/ha-google-home_get-token) Docker image.

> [!NOTE]
> You'll need to create an app-specific password on your [Google account app passwords page](https://myaccount.google.com/apppasswords). This is NOT your regular Google password.

**Telegram Bot Token:**
Create a new bot using [@BotFather](https://t.me/botfather) and copy the token provided.

**Telegram Channel ID:**
- For **public channels**: The ID is exposed in the URL
- For **private channels**: Use [@username_to_id_bot](https://t.me/username_to_id_bot) to retrieve the ID

**Timezone:**
All available timezones can be found [in this gist by heyalexej](https://gist.github.com/heyalexej/8bf688fd67d7199be4a1682b3eec7568). The default is `Europe/Paris`.

## Running

### With Docker (Recommended)
```bash
docker compose up -d
```

### Standalone
```bash
python3 main.py
```

The application will sync events from all connected Nest camera devices every 2 minutes. Use the logs to monitor activity:

```bash
# Docker Compose
docker compose logs -f nest-telegram-sync

# Standalone
# Output will appear in the terminal
```

## Web app

An installable web app (PWA) that shows every clip in the channel as one timeline: newest first, grouped by day, playing on from one clip to the next. The videos stay on Telegram. The server only keeps an index, thumbnails, and a cache of recently watched clips.

It is off until `ALLOWED_TAILSCALE_LOGIN` is set, and is meant to be reached through [Tailscale Serve](https://tailscale.com/kb/1242/tailscale-serve), which tells the app who is asking.

| Variable | Purpose |
| --- | --- |
| `ALLOWED_TAILSCALE_LOGIN` | Tailscale logins that may open the app, separated by commas. |
| `TELEGRAM_API_ID`, `TELEGRAM_API_HASH` | From [my.telegram.org](https://my.telegram.org), under "API development tools". Needed to play clips that have left the cache, and to import those sent before the app was set up: bots can't download files over 20 MB through the normal bot API. |
| `VIDEO_CACHE_GB` | Size of the video cache, until it is changed in the app. Defaults to 5. |
| `WEB_HOST_PORT` | Port on the host's loopback address. Defaults to 4757. |

```bash
tailscale serve --bg 4757
```

> [!WARNING]
> The app trusts the `Tailscale-User-Login` header, so its port must only be reachable through Tailscale Serve. Don't publish it on another address, and don't use Funnel. `/data/telegram.session` gives access to the bot: treat it like the bot's token.

The app's settings are kept in `/data/settings.json`:

- **How long clips are kept.** Older ones are deleted from Telegram as well, so the bot needs the right to delete messages. Off by default. The channel's own auto-delete timer also applies, and Telegram doesn't let bots change it.
- **Quality of new clips.** They can be made smaller before they are sent, at 1080p or 720p. A one-minute clip then takes a few seconds of processing. If it fails, the original is sent.
- **Size of the video cache.**

Clips are matched with the channel at startup and once a day, so a video deleted from Telegram also disappears from the app. That includes videos removed by the channel's auto-delete timer, if it has one.

### Live view

The app can show the camera live, through Google's [Device Access](https://developers.google.com/nest/device-access) program, which has a one-time fee of US$5. The video goes straight from Google to the browser. The first camera with a WebRTC live view is used.

1. In Google Cloud, enable the Smart Device Management API, publish an OAuth consent screen, and create an OAuth client of type "Web application" with the redirect URI `https://www.google.com`. While the consent screen is in testing, the sign-in ends after 7 days.
2. In the [Device Access Console](https://console.nest.google.com/device-access), create a project with that client ID.
3. Give it access to the camera and get a refresh token, as described in [Google's guide](https://developers.google.com/nest/device-access/authorize).

| Variable | Purpose |
| --- | --- |
| `GOOGLE_DEVICE_ACCESS_PROJECT` | The project ID from the Device Access Console. |
| `GOOGLE_OAUTH_CLIENT_ID`, `GOOGLE_OAUTH_CLIENT_SECRET` | The OAuth client. |
| `GOOGLE_OAUTH_REFRESH_TOKEN` | Gives access to the camera: treat it like a password. |

The API can't switch the camera on or off, and doesn't say whether it is off or offline.

The glass controls in `web/src/components/liquid-glass` are from [Liquid Glass UI](https://github.com/bilalgursen/liquid-glass) (MIT).

## Architecture

### Containerization

The project uses a multi-stage Docker build with separate production and development stages:
- **Production**: Minimal image with only runtime dependencies (Python 3.13, FFmpeg)
- **Development**: Includes git and curl for development workflows
- **Dev Container**: Full development environment configured in the Dockerfile for use with VS Code's Dev Containers

### Components

- `main.py`: Application entry point with async event loop and APScheduler scheduler
- `google_auth_wrapper.py`: Handles Google Home Graph API authentication with custom multi-service token management
- `nest_api.py`: NestDoorbellDevice class for interacting with Nest API endpoints
- `telegram_sync.py`: TelegramEventsSync class for managing event synchronization and Telegram delivery
- `models.py`: Pydantic-based models for type-safe data handling (CameraEvent)
- `gallery/`: The web app's server: clip index, video cache, access to Telegram's client API
- `web/`: The web app itself (React, Vite, Tailwind CSS)
- `tools.py`: Utility functions including FFmpeg-based video metadata extraction
- `requirements.txt`: Python dependencies managed via pip

## Development

The repository includes a devcontainer configuration for VS Code development. To use it:

1. Install the [Dev Containers extension](https://marketplace.visualstudio.com/items?itemName=ms-vscode-remote.remote-containers)
2. Open the workspace with the Dev Container: `ctrl/cmd + shift + p` → "Dev Containers: Reopen in Container"
3. The development environment will set up automatically with all dependencies

### Tests

```bash
pip install -r requirements-dev.txt && pytest
cd web && npm ci && npm test
```

## Credits

- [Original repository](https://github.com/TamirMa/google-nest-telegram-sync) by [@TamirMa](https://github.com/TamirMa)
- [glocaltokens](https://github.com/leikoilja/glocaltokens) for Google Home Graph API access
- [ha-google-home_get-token](https://hub.docker.com/r/breph/ha-google-home_get-token) for simplified master token retrieval
- [python-telegram-bot](https://python-telegram-bot.org/) for Telegram API bindings
- [APScheduler](https://apscheduler.readthedocs.io/) for reliable job scheduling
