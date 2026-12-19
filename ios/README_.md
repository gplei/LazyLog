# LazyLog iOS POC

This folder contains the SwiftUI iOS client for LazyLog. It lists entries, opens entry details, creates text/tag entries, and browses saved Journals through the existing `/api` routes.

Entry previews, detail text, and Journal views render LazyLog's Markdown-style headings, emphasis, and lists. Journal image markers such as `[img 1]` are replaced with their attached images while preserving text and image order. The iOS text editor remains unchanged and continues to edit raw text.

## Journals

Tap **Journals** on the left side of the main LazyLog navigation bar to open the saved Journal list. Select a saved Journal to load its current dynamic filter and render matching entries in ascending date order.

The Journal view supports:

- Saved Journal titles and filter descriptions.
- Rich text and attached images, including `[img n]` markers.
- Single-image, paired-image, and multi-image layouts.
- Tapping an image to view the full-size original.
- Pull-to-refresh.
- Sharing the Journal as a locally generated PDF using the iOS share sheet. The PDF can be sent to WeChat, Messenger, Mail, AirDrop, or saved to Files.

The PDF is generated on the device from the entries currently loaded in the Journal view. It does not publish a public Journal URL. Recipients therefore do not need access to the LazyLog server or Tailscale network.

## Open in Xcode

1. Install the full Xcode app and select it in Xcode's command line tools settings.
2. Open `LazyLog/LazyLog.xcodeproj`.
3. The Swift files in the `LazyLog` folder are already part of the app target.
4. For the iPhone Simulator, leave the API URL as `http://localhost:3002`.
5. For a physical iPhone using Tailscale, configure production on local port `3001` and development on local port `3002`:
   ```sh
   tailscale serve --bg --https=443 3001
   tailscale serve --bg --https=8443 3002
   tailscale serve status
   ```
6. Copy `LazyLog/Local.xcconfig.example` to `LazyLog/Local.xcconfig`, set `LAZYLOG_SERVER_URL` to the appropriate HTTPS Serve URL, then run the app on the iPhone with Xcode. Use `https://your-device.your-tailnet.ts.net/` for production or `https://your-device.your-tailnet.ts.net:8443/` for development. `Local.xcconfig` is ignored by Git.

Tailscale Serve keeps the service available only within the tailnet; do not use Tailscale Funnel to expose it publicly.
