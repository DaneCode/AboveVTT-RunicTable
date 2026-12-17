# AboveVTT RunicTable

1. Open your server's HTTPS origin in a browser. Expect `{"ok":true}` at the root. The default is [RunicTable](https://above.runictable.com/). A custom server must support HTTPS and WebSocket upgrades.
2. Load the unpacked extension in Brave, disable other copies, and open the toolbar icon. Check the server origin before signing in. Choose a provider configured by your administrator using the [backend login guide](https://github.com/DaneCode/AboveVTT-Backend/blob/main/standalone/LOGIN.md). Verified accounts automatically receive a private workspace.
3. If providers are unavailable, expand **Use a server key**, select your owner key file and choose **Connect private server**. The container administrator can issue a replacement with `node keys.js issue-owner home 365` from /opt/abovevtt/standalone.
4. Reload D&D Beyond tabs. Open **My Campaigns**, pick a campaign you run, then **Join as DM**. The worker checks the campaign ID against the current campaign tab and requests a fresh ticket for that campaign. New campaigns start with a separate database partition on first write. To check persistence, change a scene and reload.
5. A legacy key works only for its original campaign. Legacy and hosted data are not automatically imported. Export existing content before switching. Some browser settings remain shared by campaign number.

Click the toolbar icon from a campaign to create a guest link. Share it privately. Guests can use the separate player table in a browser without signing in. The link expires after 12 hours and can be replaced or revoked. Guests share markers, chat and dice. For manual fog, open **RunicTable · Guests** in the DM tab and choose **Start live table** with both views on the same scene. Check the guest map preview. **Publish full player image** shares the entire image URL without fog. Only use it for public images suitable for everyone.

An owner key grants DM access to the entire named workspace. Use a trusted browser profile. Scripts on a matched campaign page can operate on that campaign through the bridge. Avoid sharing your profile. Character pages cannot use the owner key to access other campaigns. The extension does not verify D&D Beyond ownership on the server.

To switch back to hosted AboveVTT, forget the key and close or reload all tabs. Revoke the key on the container to terminate access. Player grants still support only join messages and the current scene ID. External media, uploads, D&D Beyond and peer connections retain their existing endpoints.

## Maintaining the fork

Keep server logic in this directory. The manifest registers the options, bridge and background scripts. Load.js adds the page client only in private mode. AboveApi.js delegates campaign HTTP requests and MessageBroker.js selects the socket and campaign ID. The release-generated environment.js stays unchanged.

After merging upstream, run `node --test selfhost/transport.test.cjs` from the extension root with Node 22+. Check for new direct uses of the hosted endpoints and new HTTP actions. Reload the unpacked extension and verify scene persistence and reconnects. HTTP 401 indicates a missing, expired or revoked key. For 403 check campaign ID, role and origin. The tunnel must pass Authorization and WebSocket upgrades through without a login redirect.

For Brave, allow the installed extension’s exact origin as well as D&D Beyond in the container's /etc/abovevtt/environment. For example, replace EXTENSION_ID below with the ID shown at brave://extensions and restart abovevtt after updating the file. Keep existing trusted origins. A different installation path or browser may have another ID.

```
ORIGINS=https://www.dndbeyond.com,chrome-extension://EXTENSION_ID
```

The extension worker sends POST and PUT requests including the ticket request. The socket opens from the D&D Beyond content script. A successful GET alone does not verify that POST requests are allowed.
