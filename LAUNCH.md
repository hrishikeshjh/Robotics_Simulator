# Simtronix · ₹0 launch checklist

**Decision — hold the public release until the guest experience works without a server.** Aim for a first release where a student can open a link, run a circuit, edit an ESP32 MicroPython program and keep a copy of their work. The full local edition stays available for Arduino C++.

## What we have verified

Tested the production build of `8647a19` in desktop Chrome with Playwright at 1440 × 900, using a static file server with no API. This is a local rehearsal. The public URL still needs its own test.

| Visitor action | Observed result |
| --- | --- |
| Open the workbench in a fresh profile and skip the tour | The workbench opens without a framework error overlay. The session request returns 404. |
| Run the unchanged Arduino Uno Blink starter | The serial monitor prints `LED on` and `LED off` from the bundled firmware. |
| Switch to ESP32, select MicroPython and run | The serial monitor prints `IO23:1`. |
| Rename a project, close the menu and reload | The new name returns in the same browser. |
| Run the default ESP32 C++ sketch | **Blocked.** The compile request returns 501 on the test server. The serial monitor displays an HTML error page. |

## 1. Make the free edition usable

- [ ] **Add an explicit static build setting.** Start on the bench with the tour, no login requirement and no calls to missing `/api/*` routes. Preserve the existing local and hosted server builds.
- [ ] **Give every new visitor a working Run button.** Keep Uno Blink as the first example. Default new ESP32 projects to MicroPython. Never replace a returning visitor's sketch or language choice.
- [ ] **Handle unsupported C++ actions before the visitor presses Run.** Explain that edited Uno sketches, ESP32 C++ and board verification need the [local edition](README.md#run). Offer export and a MicroPython example. Never run stale Blink firmware for edited code or display HTML as compiler output.
- [ ] **Remove dead ends.** Keep the parts catalog, wiring, local profiles, library reference and local files. Hide server sign-in, admin, cloud projects, publishing, library installation and local AI controls in the static edition. Check menu items, keyboard shortcuts and direct links.
- [ ] **Label tutorials by what can run.** Walk through all [ten tutorials](tutorials/). Mark any compiler-dependent steps as local-only. Include one complete browser exercise where changing a delay visibly changes the LED or serial output.
- [ ] **Protect student work.** Explain that browser saves belong to this browser and site address. Provide an export before replacing work. Test a round trip with code, wiring and component settings. If storage is full or blocked, show an unsaved warning and keep export usable.
- [ ] **Set expectations.** Add a short limitations and privacy note, a supported-browser note and a feedback link. Explain which [component models](MODELS.md) are approximations. Ask for reproduction steps without personal details or private project files.

## 2. Put a release candidate online for free

- [ ] Use a free Cloudflare account and [connect the GitHub repository to Pages](https://developers.cloudflare.com/pages/get-started/git-integration/). Choose an available `pages.dev` name. No domain purchase, paid VM or tunnel to a personal computer is needed.
- [ ] Use the repository root, Node 24, `npm run build` and output directory `dist`. Enable the static setting from step 1. Supply **no database URL, OAuth secrets, admin email or server environment file**. Check the output against [Pages limits](https://developers.cloudflare.com/pages/platform/limits/).
- [ ] Test a preview before publishing the production branch. Review automatic deployment settings so routine pushes cannot publish an untested build. Treat preview links as shareable. Keep test projects disposable because browser storage is separate for each hostname.
- [ ] Verify HTTPS, direct navigation and refresh, worker and WebAssembly loading, and a clear fallback for unsupported browsers. Confirm that opening a legacy project link gives useful guidance.
- [ ] Record the known-good commit and deployment. Locate the [rollback control](https://developers.cloudflare.com/pages/configuration/rollbacks/) and rehearse recovery. Rolling back code cannot recover someone’s browser storage.

## 3. Release only after these checks pass

- [ ] From a clean checkout, run `npm ci`, `npm test` and `npm run build`. Repeat the static rehearsal with `python3 -m http.server 4251 --bind 127.0.0.1 --directory dist`. Vite preview includes the local API and can hide missing-server failures.
- [ ] On the actual preview URL, use a clean profile. Complete and replay the tour, run Blink, move a wire, undo it, edit and run MicroPython, then stop and restart. Check for unexpected network failures, blank screens and uncaught errors.
- [ ] Reload each board, export a project, import it in a second profile and compare code and wiring. Open an older save. Reject an invalid file without replacing the active project.
- [ ] Try a WebGPU laptop, a WebGL 2 fallback device and a phone-sized screen. Check keyboard navigation, readable controls and whether the phone needs a desktop recommendation.
- [ ] Ask three students to complete the first exercise without coaching. Fix any lost work, blocked first run or misleading result. Repeat the failed steps before announcing the link.
- [ ] Publish on the stable free hostname. Repeat the first-run and export checks there. Record the URL, commit and any known limitations in the release notes.

## Later releases

| Capability | Requirement before enabling it |
| --- | --- |
| Google/GitHub sign-in, cloud saves and admin | A compatible server runtime within the free budget, private credentials, registered HTTPS callback URLs and the existing Mumbai PostgreSQL database. Test real logins, isolation between two accounts, revocation and backup restoration. The [server guide](DEPLOY.md) describes the current Node setup. |
| Editable Arduino and ESP32 C++ online | Validate a browser compiler or an isolated backend with resource limits. Compare real sketch results and timings. Keep the desktop compiler private until this is safe and affordable. |
| Installable app and offline use | Verify cached assets, updates and project recovery before promising offline operation. |
