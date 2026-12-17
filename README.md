# AboveVTT RunicTable

This fork of [AboveVTT](https://github.com/cyruzzo/AboveVTT) lets a Dungeon Master use a self-hosted [AboveVTT backend](https://github.com/DaneCode/AboveVTT-Backend) from a D&D Beyond campaign. A single server can handle campaign storage, live updates and guest invitations without an AWS deployment.

## Connect to a server

1. Load this repository's root directory as an unpacked extension in Brave or Chrome. Disable other copies of AboveVTT first.
2. Open the extension from the toolbar. Use the default RunicTable service or enter your own server's HTTPS origin. For a private deployment, follow the [server setup guide](https://github.com/DaneCode/AboveVTT-Backend/blob/main/standalone/README.md) and allow your installed extension ID.
3. Sign in with a provider enabled by the server or select **Use a server key**. Reload your campaign page and choose **Join as DM**.

See the [extension guide](selfhost/README.md) for guest invitations, permissions and troubleshooting. Campaigns on another server are not automatically imported. D&D Beyond, external media, uploads and peer connections can still use external services.

## Changes in this fork

- The extension sends campaign requests and WebSocket connections to the selected server. The extension worker keeps server credentials out of campaign page scripts.
- DMs can invite players to a browser table and share a player map with manual fog, visible tokens and combat order. Individual vision and darkness are excluded from this view.
- **Reveal All** clears the entire fog canvas on scaled maps. Elevation lookup tolerates small color changes, and live sharing checks that the fog layer belongs to the current scene before revealing the map.

Run `node --test selfhost/transport.test.cjs` with Node.js 22 or newer. Run `node tests/fog-browser.cjs chromium` or supply the path to a Brave executable for the browser regression test.

RunicTable fork changes dated December 17, 2026. The original project's disclaimer, contribution guidance and license follow.

# Disclaimer

I (Daniele "cyruzzo" Martini) started AboveVTT as a hobby project. The initial target was just to have a shared maps and tokens,
but then things got out of hand. As this was just a way to "hack" inside DnDBeyond, I took every possible bad shortcut and ignored any best practice.
The goal was (and still is) to reach features quickly.

# Contributing
Considerations:
- Right now AboveVTT have people running games with it, so the most important rule for any PR is *we try our best to don't break things*
- Every PR *MUST* support basic compatibility with the previous versions of AboveVTT.
- Don't reformat the pieces you are not editing. It makes the PR hard to read, and you risk causing conflicts with other people work.
- Join the discord server and *talk with me* about what you are working on
- When you send me a pull request from one of your branches, don't add more features to that until I merge it (only bugfixes) 
- Try to keep different features in separate branches, so I can import them individually
- Be nice to other devs 

# License

Copyright (c) 2021 Daniele Martini

This program is free software: you can redistribute it and/or modify it under the terms of the GNU Affero General Public License as published by the Free Software Foundation, version 3 of the License.

This program is distributed in the hope that it will be useful, but WITHOUT ANY WARRANTY; without even the implied warranty of MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the GNU Affero General Public License for more details.

You should have received a copy of the GNU Affero General Public License along with this program.  If not, see <[https://www.gnu.org/licenses/](https://www.gnu.org/licenses/)>.
