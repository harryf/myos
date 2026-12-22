# Viewport.ts

Width-exact probes and screenshots in the pinned Interceptor test profile. One browser and one window: no second browser, no separate profile, no debugging port, and no window of its own. Needs the Interceptor extension connected in the test profile (`EnsureTestProfile.sh`); while it is not, use Claude-in-Chrome's `resize_window` for a 390 px check.

```bash
bun skills/Interceptor/Tools/Viewport.ts check
bun skills/Interceptor/Tools/Viewport.ts devices
bun skills/Interceptor/Tools/Viewport.ts probe <url> --widths 1440,390|devices|<name,...> --expr '<js>'|@file [--touch]
bun skills/Interceptor/Tools/Viewport.ts shot  <url> --out <path> [--width 390|<name>|devices] [--touch] [--before '<js>'|@file] [--full | --pixel] [--require-opaque] [--settle 800] [--render-wait 30000] [--height <crop px>]
bun skills/Interceptor/Tools/Viewport.ts --help
```

| Flag | Meaning |
|------|---------|
| `--widths` | Comma list for `probe`: each item a CSS width, a device name, or `devices` for every configured device (default 1440) |
| `--width` | For `shot`: a CSS width, a device name, or `devices`. **Default: every configured device**, the first written to `--out` and each other beside it as `<out stem>-<device>.<ext>` |
| `--touch` | Lay every width of this run out as a touch screen |
| `--before` | `shot` only: script run in the page after it is laid out and before the capture (expand a row, open a menu, scroll to a part); `@file` reads it from a file |
| `--height` | DOM `shot` only: crop height in CSS px (default the viewport height). The viewport height itself is the test window's height divided by the zoom, never set, so a phone width has a short viewport: pass `--height 844` for a phone screen's worth, or `--full`. `probe` reports the height; `probe --height` or `--pixel --height` exits 2 |
| `--expr` | Bare expression or zero-arg function; `@file` reads it from a file; a Promise is awaited |
| `--out` | Screenshot path (`shot`, required) |
| `<url>` | Any page. A path or a `file:` address is loaded as a `file:` address, which the test tab opens only when the Interceptor extension in the test profile has "Allow access to file URLs" switched on. Otherwise serve the folder yourself (the project's own `bun start`) and pass the http address. Viewport starts no server |
| `--full` | Whole page instead of the viewport (DOM render). A DOM `shot` turns `backdrop-filter` off in the page first, since a blurred box in view can leave the rest of a DOM render blank; `--pixel` keeps the blur |
| `--require-opaque` | DOM `shot` only: exit 12 when the capture's mean alpha below its first 300 px (to the shorter of the image and the page) is under 0.9, for a page with a solid root background that must come back opaque. Off by default: a site whose body really is transparent would trip it. `--pixel` with it exits 2 |
| `--pixel` | Compositor frame instead of a DOM render: canvas, video and form state exactly as painted; the test window's viewport at device resolution; needs the test window uncovered on a lit, unlocked display |
| `--settle` | Milliseconds to wait after load before the shot (default 800) |
| `--render-wait` | Milliseconds to wait for the page to finish rendering before the shot (default 30000). A page that is an error page, or still shows something loading in the captured area when the wait runs out, is refused with exit 15. `0` skips the wait, never the error check |

Devices: `INTERCEPTOR_VIEWPORT_DEVICES` in the Interceptor `preferences.env` (`~/.myos/MYOS/USER/CUSTOMIZATIONS/SKILLS/Interceptor/preferences.env`) lists the screens to check, as `name=width[:touch],...` (default `desktop=1440,phone=390:touch`); `devices` prints the list in use and needs no browser. A layout check is `shot <url> --out <path>` with no `--width`, which covers every one of them, and `probe --widths devices` for a measured fact.

Touch: a `:touch` device, any bare width under 500 px, `N:touch` and `--touch` are laid out as a touch screen. Chrome on a Mac answers `(hover: hover)` and `(pointer: fine)`, so the rules a phone applies never fire in this profile and a phone-width shot would show a Mac's layout. After each load the run rewrites hover and pointer conditions in the page's stylesheets so they match as on a phone; `probe` reports `touch: { rewritten, unreadable }` per width, and a cross-origin stylesheet it could not read is named on stderr. Script that asks `matchMedia` for hover or pointer still gets the Mac's answer, and so does a rule added after the load.

How it holds: the test window is never resized, moved, raised or focused, and no other window is opened, so a run never puts a window in front of your work. Each run opens a background tab in that window and makes it the window's showing tab with `tab switch`, which changes only the window's active tab. Every width, wide or phone, is reached by zooming the tab's host (`tab_zoom_set`) and loading the page fresh at that zoom, so `innerWidth` is the asked width from the first layout and phone media queries fire. A fresh load per width is what makes it hold when the window is covered or the screen is locked. Chrome zooms 25% to 500%, so a 1500 px test window reaches 300 to 6000 px; any other width exits 13 and nothing is opened to reach it. `interceptor tab keepalive` keeps the tab rendering when the window is not painting, and every run asserts the page reads visible and ticks requestAnimationFrame before it reports. After each width and at the end, the run checks the context's windows are the same set and the test window kept its bounds and focus state; any change exits 14.

`probe` prints `{ url, lifecycle: { visibility, rafTicksPerSecond }, results: [{ device, width, height, value }] }`, where `width` is the measured `innerWidth` and `height` the measured `innerHeight`. `shot` prints the saved path and refuses a blank frame.

Exit: 0 ok, 2 usage, 3 test context unavailable, 4 lifecycle not live, 5 page error, 12 blank screenshot, 13 width out of reach, 15 page did not render (an error page, or still loading), 14 test window changed during the run, or its showing tab or zoom could not be put back; other: PreflightIsolation.sh's code.

A main-world eval that a page's CSP refuses goes through Interceptor's CSP recovery, which reloads the tab once. Chrome keys zoom per host and the extension has no per-tab zoom scope, so a run zooms that host's other test-profile tabs while it runs, including the tab the window was showing when it is on the same host.

Putting things back: on exit, and on SIGINT, SIGTERM or SIGHUP, the run sets the host's zoom back to what it was before the run (100% as the profile default), switches the window back to the tab it was showing, and closes its own tab (or blanks it, when it is the window's last tab, so the window stays). Before its first change the run writes `~/.local/share/interceptor/viewport-locks/restore.json`; a run killed outright leaves it, and the next run undoes it (zoom, showing tab, probe tab) before it starts.

IntersectionObserver and ResizeObserver callbacks wait for a real paint, so a claim that rests on them is checked with the test window uncovered on a lit, unlocked display, or with a ScrubFlow recording.

Runs take turns, machine-wide, because they share the window's showing tab and Chrome keys zoom per host. Each run holds `~/.local/share/interceptor/viewport-locks/test-window.lock`. A waiting run gives up with exit 4 after `VIEWPORT_LOCK_WAIT_MS` (default 180000). A lock whose process has died is taken over.

A page that animates every frame (a canvas loop, say) clogs itself under keepalive when nothing is painting the window: keepalive runs its frames from a timer, and each eval waits longer until one times out. Before measuring, each run makes three quick evals. If any takes over a second, it exits 4 within about 7 s and asks for a lit display. Set `VIEWPORT_DEBUG=1` to print every eval with its time to stderr.

Provenance: ported from LifeOS v10.0.311.1, `skills/Interceptor/Tools/Viewport.help.md` (MIT licence). Cut for myos: the Fleet `--host` option and the loopback file server.
