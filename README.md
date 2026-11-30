# Banesë · Apartment Rental Management System

SWEN 383 • The Design Architects • Ar Bilalli, Dren Hoda, Jon Ymeri and Gent Shala

Banesë lets guests reserve entire apartments in Kosovo. Managers maintain listings, inspect reservations and block dates for maintenance. The shared server prevents double bookings even when two browser sessions find the same apartment before either guest confirms.

## Run the app

Use Node.js 24 and its included npm. There are no third-party runtime packages to install.

```sh
npm test
npm start
```

Open [http://localhost:3830](http://localhost:3830). On Windows PowerShell, `npm.cmd` also works. The server listens on the loopback address for local classroom use. Photos and fonts are included in the repository.

| Mode | Address | Persistence |
|---|---|---|
| Shared SQLite | `/` | Shared between browser sessions connected to this server. Survives restart. |
| Local browser | `/?mode=local` | Saved to one browser’s local storage. Designed for one active tab. |
| Memory | `/?mode=memory` | A fresh in-memory store after reload. |

The demo picker switches between two guests (Lira, Ben) and two managers (Arta, Leon). These are fictional identities. Authorization rules apply to the selected profile. Production authentication and payments are outside the classroom version.

## What to demonstrate

1. Sign in through the demo picker as Lira. Search Prishtina, two guests and two future nights. Atrium Loft is initially €68 per night, or €136 for the booking. Save it to the shortlist and open its location.
2. In a private window, choose Ben and open the same listing and dates. Leave that confirmation dialog open.
3. Confirm as Lira, then try as Ben. The first request saves a reservation. The second sees the fresh shared state and receives an availability error.
4. Choose Arta. In Reservations, view the agreed total. In Workspace, attempt to block the booked dates for maintenance. The service rejects the overlap.
5. Lira can cancel before check-in. Arta can now block those dates, then release them. Price edits preserve earlier booking totals. Deactivation preserves history.

Guest search combines city, capacity, dates, amenity and maximum nightly rate, then sorts by title, lowest price or smallest suitable capacity. The manager workspace supports create, edit, deactivate, blocks, ownership checks and confirmed booking value.

## Google Maps

Each active listing includes keyless Google Maps and Directions links. For an interactive in-page map, enable **Maps Embed API** in a billing-enabled Google Cloud project. Use a browser key restricted to Maps Embed API and the specific host used for your demo.

1. Copy `.env.example` to `.env` in the repository root.
2. Set `GOOGLE_MAPS_EMBED_KEY=your_browser_key`. Allow `http://localhost:3830/*` as a website referrer. If the demo uses 127.0.0.1 or a different port, allow that exact host and port too.
3. Restart the server and open a stay. The neighbourhood section centres an iframe on the listing coordinates. Browser keys are visible to the browser. The local `.env` is ignored by Git.
4. On the defense laptop, verify Google displays the map. Without a key, the direct links are available. The in-page map and external links require network access to Google.

[Google setup](https://developers.google.com/maps/documentation/embed/get-api-key) · [Embed view mode](https://developers.google.com/maps/documentation/embed/embedding-map) · [Maps URLs](https://developers.google.com/maps/documentation/urls/get-started)

## Code and design

| Pattern | Where to open it | Why it is there |
|---|---|---|
| Factory Method | `src/core/factory.js` and `server/sqlite.js` | `createService()` calls the overridable `createStorage()` to inject one of three storage types. |
| Decorator | `src/core/logging.js` | The wrapper records mutation results, forwards exactly once and preserves the original return value or error. |
| Strategy | `src/core/sorting.js` and `RentalService.search()` | Three comparators rank the same eligible records. |
| Observer | `ChangeFeed` in `src/ui/integrations.js` and `RentalController` | An announcement and a view refresh independently subscribe to saved changes. |
| Adapter | `GoogleMapsAdapter` in `src/ui/integrations.js` | One call translates an apartment into provider-specific embed, search and directions URLs. |

A `DateRange` uses [check-in, checkout). Only confirmed reservations and maintenance blocks occupy dates. The service calculates and snapshots the rate and total in integer EUR cents. SQLite acquires a write transaction before reading and rechecking the snapshot. A save failure rolls back the change. In local and memory modes each mutation works on a detached snapshot.

`RENTAL_DB` can point to a fresh classroom database, `PORT` changes the default 3830, and `RENTAL_LOG=0` disables diagnostic logging on the shared server. These values can be set in `.env`. Each database file contains a versioned JSON snapshot to keep the transaction boundary visible in the code.

## Report, source and checks

- [Five-page Part 2 report](SWEN383_P2_TheDesignArchitects.pdf) • [editable report](docs/part2/report.html)
- [Code and defense guide](docs/part2/defense-guide.html) • open the HTML locally in a browser
- [Six final UML diagrams, with PlantUML and SVG](docs/part2/uml/)
- [Domain and pattern tests](tests/core.test.js) • [SQLite, concurrent workers and HTTP tests](tests/shared.test.js)
- [Part 1 proposal](SWEN383_P1_TheDesignArchitects.pdf) • [original project overview](docs/part1-overview.md)
- [Photo credits](public/assets/CREDITS.md) • [font licenses](public/fonts/)

Run `npm test` for 28 automated checks, including two independent database connections and a forced SQLite write failure. The optional [browser walkthrough](tests/browser_walkthrough.py) exercises guest and manager actions, mobile layout, all three storage modes, direct map links and the configured iframe contract using a test key. To rerun it, install Python Playwright with <code>python -m pip install playwright</code>, install its browser with <code>python -m playwright install chromium</code>, then run <code>python tests/browser_walkthrough.py</code>. It starts its own temporary database.

## Repository history

[Team repository](https://github.com/drenhoda1/apartment-rental-management). The `part2` implementation branch descends from the original Part 1 main commit `fd65689`. To see the actual authors and milestones, run `git log --graph --oneline --all`. When merging a pull request, choose **Create a merge commit** to retain the individual implementation commits.
