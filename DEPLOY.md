# Deploy Simtronix

## Hosting choice

For an initial India-based group, start with a single **x86-64 Linux VM** in [DigitalOcean BLR1](https://docs.digitalocean.com/platform/regional-availability/). A [dedicated CPU Droplet](https://www.digitalocean.com/products/droplets) with four vCPUs, 8 GB RAM and persistent local SSD is a starting estimate. Choose a closer region if most users live elsewhere. Measure concurrent builds and memory before sizing for a class. The client renders WebGPU or WebGL locally. A server GPU will not improve the browser's frame rate.

The app needs a persistent Node service for OAuth callbacks, projects and the Arduino and Zig compilers. Caddy terminates HTTPS and compresses responses. The service listens only on loopback. Keep the app, worker assets and API on the same origin. The hosted compiler permits two simultaneous jobs. The third request receives a retry message. Server-side library installation and local Ollama access are disabled for visitors.

Use **SQLite in WAL mode** on the VM's private disk. It keeps existing accounts, profiles, sessions, projects, revisions and examples in a single transactional database. This is a single-host design. [SQLite WAL requires local shared memory](https://sqlite.org/wal.html). Before scaling to multiple app servers, migrate all stores to a managed PostgreSQL database and put compilers on isolated workers behind a shared queue. A connection string alone does not migrate the SQLite-specific project queries.

## Before you own a domain

Use Node 24 and run `npm ci` and `npm run dev -- --host 127.0.0.1 --port 5173 --strictPort`. Open [the login page](http://127.0.0.1:5173/login). **Create a local profile** works without OAuth. Local profiles belong to this browser. They cannot grant server access. Use separate development OAuth clients and the loopback callbacks in the [sign-in instructions](README.md#sign-in) to test your own account.

## Release preparation

1. Choose a stable DNS hostname and point it at the VM. In the examples below, replace `sim.example.org` everywhere. Allow inbound TCP 80 and 443 and restrict SSH to trusted administrators. Do not expose the compiler, Vite, Ollama or port 8787 directly.
2. Use an unprivileged service user and group named `simtronix` with home `/var/lib/simtronix`. Install Node 24, npm, Bash, bubblewrap with working unprivileged user namespaces, Arduino CLI and Caddy on the host. Ensure these tools are in the system service's PATH. Test on the intended Linux distribution. Never disable the sandbox to make a failed check pass.
3. Build from a clean reviewed checkout in `/opt/simtronix` as a non-root release user. Keep dev dependencies for the bundled Zig compiler. Do not copy a desktop environment file, browser profile, local database or cached builds into this checkout.

```sh
npm ci
npm test
npm run build
npm audit --omit=dev
```

4. Provision the board cores as the service user with HOME set to its private home. The versions below are the ones used for the local compiler checks. Provision the pinned library catalog as the release user before switching the release directory to read-only for the runtime. Ensure the service user can read the release and its libraries.

```sh
# As the service user
url=https://espressif.github.io/arduino-esp32/package_esp32_index.json
arduino-cli core update-index --additional-urls "$url"
arduino-cli core install arduino:avr@1.8.8
arduino-cli core install esp32:esp32@3.3.12 --additional-urls "$url"
arduino-cli lib update-index

# As the release user in the checkout
mkdir -p .flux/libraries
arduino-cli lib update-index
node --experimental-strip-types --input-type=module <<'JS'
import { catalog } from './src/hardware.ts'
import { execFileSync } from 'node:child_process'
execFileSync('arduino-cli', ['lib', 'install', '--no-deps', '--no-overwrite',
  ...catalog.map(lib => lib.name + '@' + lib.version)], {
  stdio: 'inherit', env: {...process.env, ARDUINO_DIRECTORIES_USER: process.cwd() + '/.flux'}
})
JS

# As the service user in the checkout
bash deploy/check-host.sh
```

5. Create a [Google OAuth web client](https://developers.google.com/identity/protocols/oauth2/web-server) and a [GitHub OAuth App](https://docs.github.com/en/apps/oauth-apps/building-oauth-apps/creating-an-oauth-app). Complete consent configuration for the intended audience. Register these exact callback URLs under your own hostname.

| Provider | Production callback |
| --- | --- |
| Google | `https://sim.example.org/api/auth/callback/google` |
| GitHub | `https://sim.example.org/api/auth/callback/github` |

6. Create a private root-owned `/etc/simtronix.env` with mode 0600 using the keys in [.env.example](.env.example). Set `BETTER_AUTH_URL=https://sim.example.org`, generate a unique stable `BETTER_AUTH_SECRET` with `openssl rand -hex 32`, and enter the client ID and secret for each registered provider. Startup requires at least one complete pair. Back up the server secret separately. Never put credentials into client variables or Git.
7. Set `SIMTRONIX_ADMIN_EMAILS` to a comma-separated list of verified provider email addresses. An empty list denies all admin access. Restart on changes. A profile answer, display name or client-side toggle cannot grant access. On a fresh deployment, test a non-admin account first and verify the admin account uses the correct primary provider email.
8. Install [the service](deploy/simtronix.service) under `/etc/systemd/system/` and adapt [the Caddy site](deploy/Caddyfile) for the hostname. Merge the site into any existing Caddy configuration. The reverse proxy must overwrite the client address header. If another load balancer sits in front, configure trusted proxy handling explicitly. [Caddy manages public TLS certificates](https://caddyserver.com/docs/automatic-https).

```sh
sudo systemctl daemon-reload
sudo systemctl enable --now simtronix
sudo caddy validate --config /etc/caddy/Caddyfile
sudo systemctl reload caddy
curl --fail https://sim.example.org/healthz
```

## Verification and operations

- On a test machine with Chromium, run `npm run test:accounts` after building. This exercises the production server on loopback using temporary SQLite and simulated GitHub responses. Run the five additional [browser suites](README.md#checks) on a local preview. For a real launch, separately test each registered provider, denied consent, session expiry, logout, an unauthorized admin visit, a saved project after restart, and both compilers through HTTPS.
- Verify rate limits against expected traffic, especially behind campus NAT. The process limits requests by client IP to 180 API calls and 20 compilation requests per minute. Measure compiler queue failures, CPU, memory, disk, 5xx and 429 rates, plus browser frame times on student devices. These limits and the VM size are initial settings. For an open public service, isolate untrusted compilation from the web and database host and review resource containment under load.
- The service keeps data in `/var/lib/simtronix/data/flux-simulator/auth/accounts.sqlite`. Run the command below daily and before upgrades. It uses SQLite online backup, verifies the snapshot and prints its path. Copy verified snapshots to encrypted off-host storage and test restoration periodically. Retention and off-host transfer depend on your storage provider and are not configured by the script.

```sh
sudo -u simtronix env XDG_DATA_HOME=/var/lib/simtronix/data \
  node /opt/simtronix/deploy/backup.mjs /var/lib/simtronix/backups
```

- To restore, stop the service, move the current database and its WAL/SHM files together to a protected recovery directory, then install the verified snapshot as `accounts.sqlite` owned by the service user with mode 0600. Restore the matching server secret. Restart and verify sign-in and project revisions. Keep the previous release until the new build passes these checks. Avoid logging request bodies, cookie headers, OAuth callback queries or share tokens.
