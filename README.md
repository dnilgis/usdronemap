# US Drone Map

usdronemap.com: a free map and directory of drone spray operators, thermal deer and game recovery pilots, and lost pet search pilots in the US. Static site on GitHub Pages.

## Where the data comes from

| Source | What we keep | Script |
|---|---|---|
| FAA releasable aircraft registry (registry.faa.gov) | Registrants of spray-capable drones: name, city, state, drone makers and models, number registered. Never street addresses. | `tools/faa-registry.js` |
| Public drone directories listed in `tools/sources.json` | Facts only: business name, city, state, services, and the phone, website and email the listing shows. No descriptions, reviews, photos or logos. robots.txt honored, one request per host every 4 seconds, user agent `USDroneMap/1.0`. | `tools/collect-directories.js` |
| Verified partners | Details the business confirmed | edit `_store/listings.json` |

The FAA does not publish a downloadable list of Part 137 certificate holders, so nothing is marked Part 137 confirmed.

## Files

- `_store/listings.json`: every listing with its sources and the dates each source last saw it (the source of truth). `_store/` is not published by Pages.
- `_store/excluded.json`: rows taken off the old list, each with a reason (manned aircraft, schools, agencies, makers, trusts, no drone or service). Nothing is dropped silently.
- `data/map.json`: compact copy the map, directory and profile page load (about 170 KB gzipped).
- `data/meta.json`: data date, counts and last good sizes for the guard.
- `states/`: generated state pages and state service pages. Do not edit by hand. Retired URLs become small redirect pages.
- `models/`: generated drone model pages (one per model with 3 or more operators) and the model index. Do not edit by hand.
- `index.html`, `directory.html`, `pilot.html` (profile, built by `build-pages.js`), `about.html` (built), and the hand-written guide pages.
- `claim.html` (built): "Claim this listing". Every listing that is not a verified partner links to it (`assets/claim.js`, id in the URL fragment). The claimant's mail app sends the claim to contact@usdronemap.com and they pay on the same Stripe link as `verify.html`, with a random claim code as `client_reference_id`. Turning on Verified is still a hand edit: set `"verified": true` and the details in `_store/listings.json`. Browser checks: `node --test tools/test-browser/*.test.js` (needs Playwright).
- `vendor/leaflet/`: Leaflet 1.9.4 and markercluster 1.4.1, self-hosted.
- `tools/geo/`: Census 2023 state outlines and place centroids, used to check that every point falls in its stated state.

## Refresh

Actions, "Refresh data": runs on the 3rd of each month at 09:17 UTC, or by hand.

```
node tools/faa-registry.js          # about 60 MB download
node tools/collect-directories.js   # polite crawl of tools/sources.json
node tools/build-data.js            # merge, dedupe, guard, write data/
node tools/build-pages.js           # states/, models/, about.html, pilot.html, sitemap.xml
node --test tools/test/*.test.js
```

`build-data.js` refuses to write when the merged list falls under 90% of the last good list or the FAA read falls under 90% of the last good FAA read. A directory source that comes back short keeps its last good rows.

Statuses: Verified partner; FAA registered (seen on the registry in the last 13 months); Listed (seen on a public directory in the last 13 months); Unverified (from the May 2026 list, not yet confirmed).

Drone models: `tools/lib/models.js` gives every model one name (T100, AGRAS T100 and DJI T100 are all DJI Agras T100). `data/map.json` carries a model table; each row lists its models with the aircraft count the FAA registry gives, where known. The directory filters by model with `directory.html?model=<key>`.

The May 2026 list was moved in with `tools/migrate-legacy.js` (input: `git show 5a55e5c:pilots.json`).

## Removing or fixing a listing

Edit the row in `_store/listings.json`, or set `"removed": true` on it to take it off the site (it stays in the store so a later refresh does not add it back). Then run `node tools/build-data.js && node tools/build-pages.js`, and commit.
