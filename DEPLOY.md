# Deploy Simtronix

## Cloudflare Worker

The live [login page](https://simutronix.hrishikeshjhapersonal.workers.dev/login) uses GitHub via Supabase Auth. It supports profile preferences and sign-out. Circuits remain in the browser. The Node edition below provides server projects, administration and compilers.

1. Set the Supabase Auth site URL to `https://simutronix.hrishikeshjhapersonal.workers.dev` and allow the exact redirect `https://simutronix.hrishikeshjhapersonal.workers.dev/api/auth/callback`.
2. Register the GitHub OAuth app with that site as its homepage and `https://krxbrcmougyhpnpomtpv.supabase.co/auth/v1/callback` as its redirect URI. Enable GitHub in Supabase Auth and store the client ID and secret there. Keep credentials out of the repository and the build.
3. Cloudflare Workers Builds runs `npm run build` and `npx wrangler deploy`. The Worker uses a public Supabase key and server-managed PKCE cookies. Production authentication is restricted to the configured origin. Update both origins and the publishable key when moving to another deployment.
4. Check `/api/auth/status` for the GitHub provider, then test login, profile editing and sign-out.

## Hosting choice

For an initial India-based group, start with a single **x86-64 Linux VM** in [DigitalOcean BLR1](https://docs.digitalocean.com/platform/regional-availability/). A [dedicated CPU Droplet](https://www.digitalocean.com/products/droplets) with four vCPUs, 8 GB RAM and persistent local SSD is a starting estimate. Choose a closer region if most users live elsewhere. Measure concurrent builds and memory before sizing for a class. The client renders WebGPU or WebGL locally. A server GPU will not improve the browser's frame rate.

The app needs a persistent Node service for OAuth callbacks, projects and the Arduino and Zig compilers. Caddy terminates HTTPS and compresses responses. The service listens only on loopback. Keep the app, worker assets and API on the same origin. The hosted compiler permits two simultaneous jobs. The third request receives a retry message. Server-side library installation and local Ollama access are disabled for visitors.

Use managed PostgreSQL close to the Node server for hosted accounts and projects. For a single host, leaving both database settings blank keeps the existing SQLite database in WAL mode. Keep that file on local disk. Switching the storage settings does not migrate existing accounts, browser saves or SQLite projects. Back up existing data and verify any import separately before switching an active installation.

## PostgreSQL

1. Create an empty database or a dedicated Supabase project. Create a login named `simtronix_app` with a unique random password in your database's private role manager. Leave superuser, role creation, database creation and RLS bypass disabled. As the database administrator, prepare a private schema once.

   ```sql
   CREATE SCHEMA simtronix;
   REVOKE ALL ON SCHEMA simtronix FROM PUBLIC;
   GRANT USAGE, CREATE ON SCHEMA simtronix TO simtronix_app;
   ALTER ROLE simtronix_app SET search_path = simtronix;
   ```

2. On Supabase also run `REVOKE ALL ON SCHEMA simtronix FROM anon, authenticated` and keep this schema outside the Data API exposed schemas. Better Auth handles identities. The server login owns the tables and enforces user permissions. Row-level security defaults to denying other roles access. No browser API keys are needed.
3. Set `SIMTRONIX_DATABASE_URL` in the server environment. For Supabase choose the [session pooler](https://supabase.com/docs/guides/database/connecting-to-postgres) on port 5432, using `postgresql://simtronix_app.PROJECT_REF:ENCODED_PASSWORD@POOLER_HOST:5432/postgres`. Use the project's actual host, URL-encode the password, and omit query parameters. Session state sets the private schema on each of up to five connections. Transaction pooling is incompatible with this setup.
4. Download the [database CA certificate](https://supabase.com/docs/guides/platform/ssl-enforcement) from Supabase and set `SIMTRONIX_DATABASE_CA` to its absolute file path. Put it somewhere readable by the service, such as `/etc/simtronix/supabase-ca.crt`. Remote connections verify TLS and the hostname. A provider with a publicly trusted certificate can leave the CA setting blank.
5. With the server variables and stable Better Auth secret set, run `npm run db:check`. This applies the same schema initialization as startup, enables row-level security on the application's tables and reconnects to check all eight tables. The command reads local development settings from `.env.local` when present. Production uses the service environment. An unreachable configured database will fail startup. OAuth credentials are still required for production sign-in.
6. For integration tests only, set `SIMTRONIX_TEST_DATABASE_URL` to a disposable PostgreSQL cluster on `127.0.0.1` with a login that can create databases. Run `npm test` and, after a build, `npm run test:accounts`. Every fixture creates and removes its own temporary database. The default test suite uses SQLite.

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

5. Create a [GitHub OAuth App](https://docs.github.com/en/apps/oauth-apps/building-oauth-apps/creating-an-oauth-app). Complete consent configuration for the intended audience. Register these exact callback URLs under your own hostname.

| Provider | Production callback |
| --- | --- |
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
- **PostgreSQL** — schedule encrypted off-host backups of the private schema with `pg_dump --format=custom --schema=simtronix` using a securely configured PostgreSQL service and verified TLS. Test a restore to an isolated empty database with the application role as table owner. Keep the matching Better Auth secret separately. Verify the provider's retention before relying on managed backups. The SQLite backup script below cannot back up PostgreSQL.
- **SQLite** — the service keeps data in `/var/lib/simtronix/data/flux-simulator/auth/accounts.sqlite`. Run the command below daily and before upgrades. It uses SQLite online backup, verifies the snapshot and prints its path. Copy verified snapshots to encrypted off-host storage and test restoration periodically. Retention and off-host transfer depend on your storage provider and are not configured by the script.

```sh
sudo -u simtronix env XDG_DATA_HOME=/var/lib/simtronix/data \
  node /opt/simtronix/deploy/backup.mjs /var/lib/simtronix/backups
```

- To restore SQLite, stop the service, move the current database and its WAL/SHM files together to a protected recovery directory, then install the verified snapshot as `accounts.sqlite` owned by the service user with mode 0600. Restore the matching server secret. Restart and verify sign-in and project revisions. Keep the previous release until the new build passes these checks. Avoid logging request bodies, cookie headers, OAuth callback queries or share tokens.
