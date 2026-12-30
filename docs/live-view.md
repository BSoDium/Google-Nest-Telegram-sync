# Set up live view

With one camera, live view needs no setup: Clips opens it the way the Google Home app does, and you can talk through the camera. That isn't documented by Google and may change without notice.

The steps below add Google's official live view. It is needed with several cameras, and with one it takes over if the other way fails. It can't talk.

It uses Google's [Device Access](https://developers.google.com/nest/device-access) program. The video goes straight from Google to your browser. Allow about 15 minutes.

You need a personal Google account (not Google Workspace), the web app already working, and US$5 for Google's one-time fee.

## 1. In Google Cloud

1. [Create a project](https://console.cloud.google.com/projectcreate). Any name will do.
2. [Enable the Smart Device Management API](https://console.cloud.google.com/apis/library/smartdevicemanagement.googleapis.com) for it.
3. Set up the [consent screen](https://console.cloud.google.com/auth/overview) for external users, then publish it under "Audience". If you leave it in testing, live view stops working after 7 days. It doesn't need Google's verification.
4. [Create an OAuth client](https://console.cloud.google.com/auth/clients/create) of type "Web application", with `https://www.google.com` as its redirect URI. Keep its ID and secret.

## 2. In the Device Access Console

1. Open the [console](https://console.nest.google.com/device-access), accept the terms and pay the fee.
2. Create a project with the OAuth client ID from above. Leave events off. Keep its project ID.

## 3. In Clips

```bash
docker compose run --rm setup
docker compose up -d
```

Keep what is already set up, and say yes to live view. It asks for the IDs above, then gives you a Google address where you choose the camera. Google warns that the app isn't verified: it is your own, so open "Advanced" and continue.

## Good to know

- With several cameras, the first one that supports live view in a browser is shown.
- With one camera, live view can also talk through it, and switch it on and off after asking. Everyone in `ALLOWED_TAILSCALE_LOGIN` can do that. Google has no official way to, so Clips asks the service behind the Google Home app, which may change without notice.
- If presence sensing is on in Google Home, it can switch the camera back when you leave or come home.
- To remove the access, use [Google's connections page](https://myaccount.google.com/connections).
