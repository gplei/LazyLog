# LazyLog

LazyLog is a personal journal for dated Logs, Markdown text, tags, photos, Journals, and quick links.

It has two clients:

- A Web app that runs on your private server.
- A native iOS app that keeps a local copy of your Logs and works offline.

The server keeps the main database and backup. The iOS app synchronizes with it when the server is reachable.

## Repository and data directories

The Git repository and LazyLog's runtime data are separate directories. In this development workspace, the repository is named `dev`; the repository may also be cloned using the name `LazyLog`.

```text
LazyLog/
├── dev/                 # LazyLog source repository
│   ├── server/
│   ├── web/
│   ├── ios/
│   └── package.json
└── data/                # Runtime data, independent from the repository
    ├── db/              # SQLite databases
    ├── uploads/         # Uploaded images
    ├── favicons/        # Downloaded qLink favicons
    └── ...
```

The data directory is selected by `DATA_ROOT` in `.env.local` or `.env`. The default example configuration uses `../data`, so running the server from the repository directory keeps databases and personal files outside the Git checkout. Do not commit the data directory.

## Start the Web app

Requirements:

- Node.js (npm is included with Node.js)
- Git

If Node.js is not installed, download the **LTS** installer from the [official Node.js download page](https://nodejs.org/en/download/). npm is included with Node.js.

If Git is not installed, download it from the [official Git download page](https://git-scm.com/downloads), or install the platform's standard developer tools that include Git.

After installation, verify Node.js, npm, and Git:

```sh
node --version
npm --version
git --version
```

Clone the repository first:

```sh
mkdir LazyLog
cd LazyLog
git clone https://github.com/gplei/LazyLog.git dev
cd dev
```

From the project directory:

```sh
npm install
npm run setup
npm run build
npm run start
```

Then open the address shown by the server, normally:

```text
http://localhost:3001/
```

For development, use:

```sh
npm run dev
```

Run the automated Web API smoke test with:

```sh
npm test
```

The test creates temporary databases and does not use your configured data directory.

The server reads `.env.local` first and then `.env`. If neither file exists, `npm run setup` creates `.env.local` from `.env.example`.

The database and uploaded files are placed under `DATA_ROOT`. Check `.env.local` before running setup. Existing databases are preserved; setup creates missing database files and directories but does not replace existing data.

## Install the iOS app

Before installing, set the server URL in:

```text
ios/LazyLog/Local.xcconfig
```

Use `Local.xcconfig.example` as the template. Point the URL to either the test server or the production server.

### Install with Xcode

This is the normal development method:

1. Open `ios/LazyLog/LazyLog.xcodeproj` in Xcode.
2. Select an iPhone, iPad, or Simulator.
3. Press Run.

Testing on your own devices with Xcode does not require a paid Apple Developer membership.

### Install with AltStore Classic

AltStore Classic is useful when you want to install an exported IPA without opening Xcode each time.

1. Install [AltServer](https://altstore.io/) on the Mac or Windows computer.
2. Use AltServer to install AltStore Classic on the iPhone or iPad.
3. Export a signed `LazyLog.ipa` from Xcode.
4. Open the IPA in AltStore and tap **Install**.
5. Keep AltServer running on the same Wi-Fi network, or connect the device by USB, so the app can be refreshed.

With a free Apple Account, AltStore apps must be refreshed at least every seven days. See the [AltStore Classic guide](https://faq.altstore.io/altstore-classic/altserver).

Deleting the app removes its local database, downloaded images, and pending changes. Refreshing or updating the app is different from deleting it.

### TestFlight or App Store

TestFlight and App Store distribution require Apple Developer Program membership. They are not needed for personal use. See [Apple Developer Program](https://developer.apple.com/programs/).

An IPA cannot normally be installed by simply tapping it in Files or AirDrop. It must be signed and installed through Xcode, AltStore, TestFlight, or the App Store.

## Use LazyLog

### Logs

- Create a Log with text and a date.
- Use Markdown-style formatting such as bold text, headings, lists, tables, and links.
- Add or remove tags from the Log Detail View.
- Add, remove, and reorder photos from the Log Detail View.
- Pin Logs for quick access.
- Move Logs to Trash and restore them later.
- Search by tag, description, date, month, pin, or other filters.

On iOS, New Log contains only the text editor. The date defaults to today. Add tags and photos after saving from the Detail View.

### Photos

The Web app stores uploaded photos on the server and creates thumbnails. The iOS app stores photos locally first and synchronizes them later.

The Web app has a small favorite-image feature for reusable images. It is not part of the iOS app. A Log without a real photo may use the LazyLog logo as a visual fallback; the logo is not saved as Log content.

### Journals

A Journal is a view generated from a filter. It is not a separate copy of the Logs.

1. Filter the Log list.
2. Open **View Journal**.
3. Set a title if desired.
4. Save the filter as a Journal Preset when you want to reuse it.

Journal entries are shown oldest-first. The Log list is shown newest-first. A Journal cannot be opened without a filter.

The iOS app can open saved Journal Presets and create a PDF locally for sharing.

### Trash

Deleting a Log normally moves it to Trash. From Trash, you can restore a Log or permanently delete it. **Empty Trash** permanently removes all Logs currently in Trash.

## Offline use and synchronization

The iOS app saves changes locally first. The same Log workflow is available whether the server is reachable or not.

Synchronization starts when:

- the app opens;
- a local change is saved;
- the Log list is refreshed; or
- a pending synchronization is retried.

The app does not continuously synchronize when nothing has changed. When the server is reachable, iOS uploads local changes and downloads server changes. The first sync on a new installation downloads the server data and images.

If the same item changed in two places, the server version wins. Server backups are the recovery source; the iOS app is not used to rebuild an empty server.

For sync testing, use a separate test database and data directory. Never test synchronization against production data.

## Backups

The Tool tab provides two backup choices:

- **DB only**: backs up the SQLite databases.
- **Full data**: backs up databases, uploaded images, thumbnails, favorite images, favicons, and other files under the data directory.

DB only is selected by default. You can type a different server-side backup path or use **Choose…** to browse for one. The backup path must be outside the current data path.

The server database and its image files together make up the complete LazyLog data set. Back up both before major maintenance or schema changes.

## Private access with Tailscale

Tailscale lets your iPhone or iPad reach the private server outside your home network. Install Tailscale on the server computer and the iOS device, and sign them into the same tailnet.

For the current production/development setup:

```sh
tailscale serve --bg --https=443 3001    # production
tailscale serve --bg --https=8443 3002   # development
tailscale serve status
```

Use the production URL without a port, or the development URL with `:8443`:

```text
https://your-device.your-tailnet.ts.net/
https://your-device.your-tailnet.ts.net:8443/
```

Keep Tailscale Serve private to your tailnet. Do not use Tailscale Funnel for LazyLog.

## Troubleshooting

- If the server says a database is missing, check `DATA_ROOT` and run `npm run setup` only after confirming the intended data path.
- If iOS shows no Logs after reinstalling, wait for the initial synchronization to finish.
- If synchronization fails, keep the app open and retry after the server is reachable.
- If an AltStore installation stops opening after several days, refresh it through AltServer.
- If a physical iOS device cannot connect, check the server URL, Tailscale connection, and whether the server is running.
