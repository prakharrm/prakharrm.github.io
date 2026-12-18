# Private site analytics

The portfolio repo owns this service and the static dashboard entry point. GitHub Pages serves /dashboard/ (the directory URL may add a slash) and embeds https://analytics.prakharmahant.me/dashboard. Reports and link management require a server session. The shell is public. Keep the analytics directory excluded from Jekyll via ../_config.yml. If switching to raw Pages artifacts, publish only the static portfolio files and dashboard directory.

## Deploy to Vercel

The portfolio stays on GitHub Pages. Import the portfolio repo into a separate Vercel project using the repository root, framework Other, and the committed vercel.json settings. Only public/ and the Node function are served by Vercel. Use Node 22 and npm ci. No build command or persistent disk is required.

1. Run npm ci in the repo root. Link Neon locally and keep .env.local and .neon untracked. Run npm run migrate with DATABASE_URL_UNPOOLED set to the direct URL. The additive SQL in analytics/schema.sql creates the portfolio_analytics schema in a single transaction. Test future migrations on a disposable Neon branch first. This initial migration creates empty tables and does not import any separate SQLite files.
2. In Vercel production settings set DATABASE_URL to the pooled Neon connection string. Set ADMIN_TOKEN and CRON_SECRET to separate random secrets. Generate each locally with `node -p "require('node:crypto').randomBytes(32).toString('hex')"`. Keep the admin token in a password manager. Never expose the direct migration URL, admin token or cron secret to client code. Keep previews separate from production.
3. Optional RETENTION_DAYS defaults to 90. Optional SITES defaults to `{"prakharmahant.me":["/"],"pitch.prakharmahant.me":["/tastedubs/"]}`. Changes require redeploying. Rotating ADMIN_TOKEN invalidates previous sessions. Admin sessions expire after eight hours. Rate limits and sessions are shared across instances. Vercel Cron calls /purge daily at 03:25 UTC with CRON_SECRET. Monitor failed runs. Expired events, sessions and rate-limit keys are removed on the next successful run. Aliases remain until explicitly removed.
4. Add analytics.prakharmahant.me to the Vercel project. Set the Namecheap analytics CNAME to the exact target Vercel displays. Keep apex, www and pitch records unchanged. Ensure production allows public access to the tracker and collector. Admin login validates the exact analytics HTTPS origin. Verify /privacy and /tracker.js and confirm /report returns 401 without a session. Visit https://prakharmahant.me/dashboard and verify login and logout. If the frame is blocked use https://analytics.prakharmahant.me/dashboard directly.
5. For local development set ADMIN_TOKEN in .env.local and run npm start. It binds 127.0.0.1 on PORT or 8787. Use the HTTPS test harness for login. Avoid logging query strings, credentials or request bodies.

## Integration and privacy

Add each exact HTTPS host and static pathname to SITES, restart, then include this in the corresponding page head. Match trailing slashes. Use one tag per document.

```html
<link rel="privacy-policy" href="https://analytics.prakharmahant.me/privacy">
<script defer referrerpolicy="no-referrer" src="https://analytics.prakharmahant.me/tracker.js" data-path="/tastedubs/"></script>
```

Allow the analytics origin in script-src and connect-src. For a single-page app only document loads count. Use public static paths and stable, nonpersonal data-section and data-cta labels. Fallbacks include IDs, first CSS classes and tag names. Never use dynamic user identifiers in these fields, campaign codes, UTM values or aliases. The tracker sends referring host only, plus ref and five slug-format UTM fields. Avoid tracking private pages or forms with sensitive metadata.

The head link preserves the pitch layout. Also share the privacy URL in outreach and provide a visible notice on new sites. If prior consent is required, load the tracker only after consent. The tag currently starts automatically. Before testing on production, visit https://analytics.prakharmahant.me/privacy and disable analytics in each of your browsers. Reload open pages. Localhost, unlisted hosts and paths, GPC and DNT are excluded automatically. Only operate trusted subdomains because the anonymous cookies span the parent domain.

## Reading reports

Create a link with an alias, destination and unique code such as td001. Copy the displayed URL. Select a link and Apply to see matching sessions, including earlier events in those sessions. Shared links and repeat visits can mix audiences. Tagged arrivals count tagged page loads. Returning visitors have an earlier retained view in another session. Sessions expire after 30 minutes, visitor cookies after 90 days since the latest page load.

Apply refreshes the snapshot. Dates are UTC, up to 366 days. Active counts distinct visitors with activity in the last minute inside the filters. Average engagement divides active milliseconds by views in range. Time is estimated in ten-second samples while visible and within a minute of input. Section visibility is sampled and can overlap. Depth includes the initial viewport. Short visits, simultaneous tabs, blocked cookies and unreliable page exits affect estimates. Device families and crawler filtering use approximate user-agent rules. Public ingestion can be spoofed. The service limits requests per IP per minute (six login attempts, 180 collection batches, 180 other API calls). Reports use a consistent PostgreSQL snapshot.

## Local checks

From the repo root run npm test with TEST_DATABASE_URL pointing to a freshly migrated disposable Neon branch. The test writes synthetic records and exercises retention. Never run against production. Use a separate empty migrated branch for the browser checks. From analytics/ set TEST_DATABASE_URL to that branch. For the Windows Chrome smoke test, generate disposable .test-key.pem and .test-cert.pem here using `openssl req -x509 -newkey ec -pkeyopt ec_paramgen_curve:prime256v1 -nodes -keyout .test-key.pem -out .test-cert.pem -subj /CN=localhost -days 1` then run `node browser-test.mjs`. It uses local ports 18923–18924, an isolated Chrome profile, fixture pages and a temporary certificate exception. Delete the generated .test-* files and profile after testing. Verify live DNS, TLS, Pages routing and the opt-out after deployment.
