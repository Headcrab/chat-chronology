# Chat Chronology

**English** · [Русский](README.ru.md) · [简体中文](README.zh-CN.md)

Find an old ChatGPT conversation by title or by date. Chat Chronology adds a calendar and title search to the **Recent** section of the ChatGPT sidebar in Microsoft Edge and Google Chrome.

## Get started

1. On GitHub, choose **Code → Download ZIP**, then extract it.
2. Open `edge://extensions` in Edge or `chrome://extensions` in Chrome.
3. Turn on **Developer mode**, select **Load unpacked**, and choose the extracted folder that contains `manifest.json`.
4. Open [chatgpt.com](https://chatgpt.com/), sign in, and expand the sidebar. Look for the new controls under **Recent**.

To update, replace the files in the folder you originally loaded. Then reload the extension and refresh the ChatGPT tab. Keeping the installation folder preserves the extension's browser storage.

## Find a chat

| View | What it does |
| --- | --- |
| **List** | Shows ChatGPT's regular recent-chat list. |
| **Week / Month** | Shows conversations by creation date. Click a date to open that day's list. |
| **Year** | Shows a heatmap. Color intensity is scaled to the busiest day in that year. Hover over a day to see its count. |
| **All chats** | Searches the titles of available regular, pinned, archived, and project chats. |

The first sync can take a while for a large history. Calendar days and search results fill in as pages arrive. Dates are displayed in your browser's time zone. An asterisk marks a last-updated date used when the creation date is unavailable.

## Accounts and settings

Switch accounts or workspaces using ChatGPT's own profile menu. The extension follows the active ChatGPT session, shows that account's history, and restores the color palette, appearance, and language saved for it. It clears the old search when it detects a switch. If a switch happens without a page reload, detection can take up to about 20 seconds in the visible tab.

Use **Settings** to choose one of four palettes, follow ChatGPT's light or dark appearance, or override it. Language can follow ChatGPT or be set manually. The interface is available in English, Russian, Kazakh, German, French, and Spanish. Other site languages use English labels with local date formats.

When upgrading from a version with profile-wide settings, the first account or workspace detected inherits those settings. Other accounts start with defaults.

## History and privacy

History is cached separately for each account and workspace in the browser. The cache stores chat titles, links, IDs, and dates. The extension queries ChatGPT directly for history and keeps session credentials out of the cache. It does not collect analytics or download message bodies.

The extension checks for changes when the cache is more than 15 minutes old and the history view is in use. It does a full reconciliation when the history is next used after about a day. **Refresh** starts a full reconciliation immediately.

## Troubleshooting

- **Controls are missing:** check that the loaded folder contains `manifest.json`, then refresh the ChatGPT tab and expand **Recent**.
- **An account's history looks incomplete:** check the active account in ChatGPT's profile menu and use **Refresh**. The extension lists any categories it could not load.
- **A sync no longer works:** Chat Chronology uses ChatGPT's web interface and internal endpoints. Changes to ChatGPT can affect it. When reporting an issue, include the browser and extension versions and the error text. Leave out chat contents and session data.

## Development

The extension runs directly from the source folder. Tests use Node.js 24+ and jsdom. Run `npm install`, then `npm test`.
