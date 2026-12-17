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

## Combat automation

In a self-hosted DM campaign, open **RunicTable · Guests** and enable **Combat automation**. The settings are local to this campaign in your browser. You can resolve DM actions without starting a live table. Use one DM tab to run combat.

1. Choose an actor and target. **Target selected token** uses the first selected map token. Assign current HP, maximum HP and AC to combatants before rolling.
2. Choose **Attack vs AC**, **Damage**, **Heal** or **Death save for target**. Enter an attack bonus and a positive number or a single dice expression such as `2d6+3`. The supported dice are d4, d6, d8, d10, d12, d20 and d100, up to 20 dice.
3. Check AC, roll mode and defense. **Auto** recognizes simple damage types in available monster data. It defaults to normal if data is missing. Check conditional defenses and character abilities manually. Choose a specific defense to override it.
4. **Roll & apply** updates the VTT token. It does not write to D&D Beyond character sheets. A sheet refresh may replace token values. Natural 1 misses and natural 20 doubles damage dice. Flat amounts stay fixed. Temporary HP absorbs damage first. **Undo last change** restores one unchanged token and leaves chat and initiative history intact.

### Turn effects and saves

- Use **Start concentration** or the existing Concentration(Reminder) condition. Enter a CON save bonus for automatic saves. Leave it blank to queue the DC and resolve it later with **Roll concentration save**.
- At zero HP, player tokens get a death save prompt when their turn starts. Roll from the panel. Three successes stabilize, three failures mark death, a natural 1 adds two failures, and a natural 20 restores one HP. **Reset death saves** clears the counters and death status.
- Choose Damage or Heal and set the turn timing and count. **Set effect** replaces the target's single recurring effect. Each use of the tracker's **Next** button processes the outgoing and incoming turns. **Previous** does not reverse those effects. Disable automation to pause processing.

### Guest requests

Start the live table and enable **Allow guest requests**. Guests open **Combat action** and choose a visible player or player-owned actor and a visible target. Anyone with the invite can propose actions for any eligible actor. Display names do not prove ownership. Verify the actor, modifiers and action using **Review guest action** before choosing **Approve & roll** or **Decline**.

Requests expire after 90 seconds. Guest decisions appear in table chat. **Share results for visible tokens** also posts DM roll outcomes for visible targets. Results can reveal combat information such as damage and concentration outcomes. Raw HP, AC and monster sheets stay out of the guest frame.

### Condition rules

Turn on **Apply condition rules** inside Combat automation. The DM panel uses active native token conditions and the panel's own effects for both DM rolls and reviewed guest actions. Effects created here are stored on the VTT token and listed in the panel, separately from native condition badges and D&D Beyond character sheets. Avoid applying the same condition in both places. Removing a panel effect leaves native conditions intact.

- Select an actor and target. Check the modifier explanation above the action before rolling. Opposing sources of advantage and disadvantage cancel. The **Actor ability check** uses the check bonus and selected roll mode. Use **Ignore conditions for this roll** to bypass the condition modifiers and action block once.
- For a prone, paralyzed or unconscious target, verify the distance. Automatic estimates use the nearest occupied squares on a square grid in feet. Use the distance selector for elevation, unusual footprints or other grids. Mark **Actor sees fear source** when appropriate. The panel does not infer special senses, line of sight or immunity to conditions.
- Choose a target condition, start or end of the target's turn, and optionally a duration and save DC with a bonus. **Set condition** replaces an existing panel effect of that name on that token. Blank duration means unlimited. Blank DC disables the repeated save. A successful save or elapsed duration ends the effect. Timers advance on **Next**, not on **Previous**.
- To link an effect, first target the caster and start concentration. Then select the caster as actor and the affected token as target. Check **End with actor’s concentration** before setting the condition. Losing concentration through this panel removes the linked effects in the current scene. External changes are checked on the next turn. Undo covers linked changes made together.
- Incapacitation blocks actions through this panel. The panel does not intercept independent sheet rolls, movement, or actions taken elsewhere. Death saves remain available. Guest chat shows outcomes without the DM's condition breakdown.
