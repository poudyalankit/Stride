# Stride Fitness

Install Node 24 and run `npm ci` in the repository root. Double-click **scripts/Start Stride.command** on this Mac, then open http://127.0.0.1:49218 in a regular browser window. Keep the terminal running for the Mac copy. The launcher uses Node 24 or the Node runtime bundled with ChatGPT on this Mac.

The local server only listens on this Mac. Its database is independent of the hosted app.

## Repository layout

- `src/client` holds the app, UI components, workout editor, nutrition, history, settings and service worker.
- `src/server` handles sign-in, sync and notifications. Client and server share validation and log calculations in `src/shared`.
- `src/styles` contains CSS imported in cascade order by `style.css` and `welcome.css`.
- `public` contains the HTML shell, manifest, icons and Shortcuts. The build preserves the installed app’s URLs.
- `migrations` contains D1 schema changes. `scripts` holds build and local development tools.
- `tests` runs against synthetic data and mock services. GitHub Actions runs `npm test` on pushes and pull requests.

Run `npm start` for local development or `npm run build` to create the Cloudflare Pages bundle.

## Logging

Choose Set Up under Training to set weekly goals and build your first workout. Use Settings → Weekly Goals to adjust lift and run targets and My Workouts to change the rotation. Weeks start on Monday. Change the exercise names, order and sets. Starting a session copies the template into your log so later changes leave existing sessions intact. Choose **Start** for the suggested workout or **Switch** to select another. Enter pounds and reps in separate cells. Previous values come from prior sessions. Use **Next exercise** or the progress segments to move between exercises. Changes save automatically. **Close** leaves the session available to resume, and **Finish** marks it complete. Tap the exercise name to jump to another exercise and see set counts. **Add exercise** offers suggestions and custom names. **Notes** saves workout notes. Use **•••** to rename or remove an exercise or delete the workout.

Tap the date under the heading to expand or collapse the month. Use the chevrons to browse and select any day to return to its week. Green marks a lift with at least one logged rep. Orange marks a run. Purple means meals were logged with the required values and all configured nutrition goals were met. Calories default to **Bulk** (target or higher) for new and imported targets. Choose **Cut** (target or lower) for a calorie limit. Protein is always a minimum. The calendar uses each day's historical targets.

Use **Add meal** to log food. Check **Save for next time** to create a one-tap entry. The latest four saved meals appear directly under Nutrition. Tap **Saved meals** for the full list. Use the week picker to backfill previous days.

## Performance checks

Run `node tests/benchmarks/benchmark.js` to compare dashboard data selection and in-memory updates with the original full-history approach. Serve the repository root on a private loopback test origin and open tests/benchmarks/storage-benchmark.html to time IndexedDB commits and in-memory updates. It generates synthetic data and removes its temporary database on completion. Neither test measures the full interface.

## Backups

The app stores changes in IndexedDB and sends pending entries to the local server when available. Check for **Saved on Mac** before clearing any browser data. Local storage is tied to the browser profile and address. The server database is in ~/Library/Application Support/Stride/stride.sqlite. Anyone using this Mac with access to the running local server can access its data. Use only on a trusted computer.

Settings includes Download JSON and import. The JSON is a full event backup, including superseded and deleted entries. Keep it private.

## Development

Run `npm test` in the repository root. Tests use in-memory SQLite. Restart the server after a rebuild and reopen the page to activate the new offline cache.

## Cloudflare Pages deployment

The live build uses src/server/cloud.js as its only entry point. Run the following from the repository root with Node 24 and the dependencies in package-lock.json installed.

```sh
npm test
node node_modules/wrangler/bin/wrangler.js d1 migrations apply stride-fitness --remote
node node_modules/wrangler/bin/wrangler.js pages deploy dist/pages --project-name stride-ankitpoudyal --branch main --no-bundle
```

Only deploy dist/pages. The local server is not safe standalone public entry points. The Pages Worker refuses other hostnames, including preview URLs. D1 binding DB holds entries, the original account ID for offline migration and hashed sessions.

In IONOS, the stride CNAME points to stride-ankitpoudyal.pages.dev. The Google web client needs https://stride.ankitpoudyal.com as its JavaScript origin and https://stride.ankitpoudyal.com/auth/google as its authorized redirect URI. Put its public client ID in GOOGLE_CLIENT_ID in Pages production settings and redeploy. No Google client secret is needed. The Worker verifies the Google ID token, including its issuer, audience and nonce. Each session uses the verified subject to scope entries. The profile header guards against stale tabs and cannot select the account. STRIDE_SIGNUPS controls new logins. Set it to open for verified Google users or closed to keep sign-in limited to the original account. This switch does not revoke existing sessions. The original account retains the old local database. Other profiles have separate offline stores and draft keys.

Sign in on trusted devices only. The 30-day server session renews during active use. An expired session pauses sync. Reconnect as the same account to recover pending edits. Anyone with access to a signed-in device can read its offline log. Sign out from Stride settings while online to revoke this device's session and remove its offline copy. The Mac-only database and the private cloud database are separate. To migrate once, download the JSON backup on localhost and import it in the signed-in app. The full event export includes old edits and deletion history.

## Account deletion

Apply migrations/0005_account_profiles.sql before deploying the account removal routes. Existing accounts retain their original offline identifiers. New accounts get a random profile identifier, including when someone signs up again with the same Google account.

Settings → Delete Account offers an export, verifies the same Google identity, then asks for final confirmation. A five-minute verification is bound to the initiating session. Deletion removes cloud entries, templates, account mappings and sessions in a single batch. Foreign keys cascade to notification subscriptions, Shortcut keys, check schedules and verification records. The initiating browser clears its offline store. Clear other devices’ site data and downloaded backups separately. Disable any remaining personal Shortcut automations on the phone.

## History

Tap History to browse workouts, nutrition or weight by date. Expand a lift to review its sets, or choose a date to return to the daily log. History uses the same offline data as the dashboard.

For runs, enter distance in miles and either total time or pace per mile in minutes and seconds. Editing one recalculates the other.

## iPhone reminders

On iOS 16.4 or newer, open the installed Home Screen app. In Settings → Reminders, enable notifications, send a test and copy a new private key. Download the signed Stride Random shortcut, paste the key during setup, and run it once. Refresh status in Stride to confirm the check arrived. Never share the paired shortcut.

Set up six daily Time of Day automations at 1 PM, 2 PM, 3:30 PM, 6 PM, 7 PM and 8:30 PM. Choose Run Immediately → Stride Random and disable Notify When Run. Two independent random integers from 0 to 149 select one of three times per window with equal probability. The first draw of the day persists per device. A check needs internet and must arrive within 15 minutes of its selected time. Open Reminders after changing time zones. Old Stride Check installations retain the old schedule until upgraded.

Afternoon checks look for less than 40% of a minimum target. Evening checks look for unmet minimums or an unlogged day in cut mode. At most one nutrition reminder per day. Friday through Sunday afternoon checks prioritize unmet weekly lifting or running goals, once per week. The app sends a Web Push through the browser push service. Sign-out or an expired session stops reminders. Reconnect after signing back in.

Deployment uses the existing Pages project. The reminder tables are in migrations 0002 through 0004. STRIDE_PUSH is a Pages secret. Do not rerun scripts/setup-shortcut-push.js unless intentionally rotating the application key. No scheduled Worker is needed. Run node tests/reminders-test.js for simulated delivery checks.

## Interaction and performance

In the installed touch app, swipe the calendar to move by week or month, or swipe the lifting sheet to move between exercises. The app limits multi-touch zoom in standalone mode and respects Reduce Motion. Browser zoom remains available in regular tabs. iOS manages icon appearance separately. Settings → App Icon has the original blue PNG and setup guidance.

Run npm run bench for repeated data lookups with five years of sample entries. These measurements exclude layout, startup and network. The History view retains one panel per tab until dismissal. Dates and goal lookups invalidate on writes, and panels refresh when the relevant history page changes.
