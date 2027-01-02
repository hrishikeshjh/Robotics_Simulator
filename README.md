# <img src="public/sim-cube.svg" width="32" alt="" /> Simtronix

A local WebGPU robotics and electronics workbench for Arduino Uno R3 and ESP32 DevKitC V4. Each board has a separate autosaved circuit and sketch.

## Run

Use Node 24 and run `npm ci` once, then `npm run webgpu` on this Linux laptop. It starts or reuses the local app at http://127.0.0.1:5173/ and opens a separate Chrome app window. Keep the server running while working. The launcher enables Vulkan for this Chrome process and prefers Intel on this dual-GPU laptop to avoid a cross-adapter texture allocation failure. Set `CHROME_BIN` or `VK_DRIVER_FILES` to override the executable or Vulkan driver. It doesn't modify your normal Chrome profile.

For other systems, use `npm run dev` and open the printed localhost URL. The footer identifies the actual renderer. The app requests WebGPU first and uses WebGL 2 if necessary. Loading includes the fonts, starter firmware, AVR worker, materials, shaders, and initial frame. No remote graphics assets are required.

## First visit

The hosted app opens **Sign in** on a fresh visit. Use **Continue with GitHub** to sign in. The CSS robot appears for at least three seconds while each page loads. Existing workspaces and shared project links go directly to the bench. For local development, open [the separate login page](http://127.0.0.1:5173/login) or press **Sign in** on the bench.

After GitHub sign-in, choose a mascot to guide you through an eight-step practice circuit. Follow the tips for each part. Switch A2 between 0 V and 5 V before and after connecting ground, compare the LED current, inspect the sketch, then run and pause Blink. The steps advance without a loading screen. Reload the tab to resume. Completion is remembered per account in this browser. Replay from **Settings → Build your first circuit** without replacing your project.

The workbench opens after Blink. **Settings → Replay guided tour** starts a separate 13-step controls tour covering board selection, saving, camera views, components, wire editing, measurement, the IDE, libraries, serial tools, tutorials, account settings and running Blink. Use Next, Back or the arrow keys. Reload in the same tab to resume. Skip tour or Escape dismisses it. The Blink shortcut runs only when the original starter project is unchanged.

## Sign in

The [Cloudflare edition](DEPLOY.md#cloudflare-worker) uses GitHub through Supabase Auth for sign-in and profile preferences. Export circuits as files to move them between browsers. The following server storage and administration features apply to the Node edition.

The first sign-in opens **Your profile**. Choose one of twelve mascots and a display name. College or workplace, experience and learning goal are optional. Edit or remove those answers from the account menu. Guest details stay local and never become server credentials. Signed-in profiles are separate. Local sketches persist after sign-out and are visible to anyone sharing the browser. Use **Projects & history** to create a server copy or export a file.

**Administration** appears only for verified provider emails listed in the private server setting `SIMTRONIX_ADMIN_EMAILS`. The server enforces this for every admin operation. Administrators can search users, see counts and revoke non-admin sessions. The page omits private project contents and questionnaire answers.

### Configure the local server

1. Use Node 24 and run `npm ci`. If `.env.local` does not exist, copy [.env.example](.env.example) to `.env.local` and set `BETTER_AUTH_SECRET` to the output of `openssl rand -hex 32`. Keep that value stable and private.
2. Register a GitHub OAuth App with the URLs below. Use `http://127.0.0.1:5173` as the homepage and `BETTER_AUTH_URL`. The scheme, host and port must match the URL used to open the app.
3. Put each client ID and secret in its corresponding pair of server variables. Keep these in `.env.local` or a server secret store. Never use a `VITE_` prefix for secrets. Restart the local server, open **Sign in** and choose the configured provider. A provider without credentials appears as unavailable.
4. After the provider returns you to the workbench, open the account menu to verify the identity and sign out.

| Provider | Callback URL | Server variables |
| --- | --- | --- |
| [GitHub OAuth App](https://docs.github.com/en/apps/oauth-apps/building-oauth-apps/creating-an-oauth-app) | `http://127.0.0.1:5173/api/auth/callback/github` | `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET` |

The server stores accounts, seven-day sessions, profiles, projects, revision history and published examples in one database. For [Supabase PostgreSQL](DEPLOY.md#postgresql), set `SIMTRONIX_DATABASE_URL` and `SIMTRONIX_DATABASE_CA` privately, then run `npm run db:check` to initialize and verify the tables. Leave both blank to use SQLite under `$XDG_DATA_HOME/flux-simulator/auth` (by default `~/.local/share/flux-simulator/auth`). Switching databases does not copy old data. Guest profiles and browser saves stay on the current device.

Better Auth handles sign-in. It encrypts provider tokens with the server secret. The browser uses an HTTP-only session cookie. The sign-in flow requests identity and email access only.

For production, use the [deployment guide](DEPLOY.md), including the Node server, Caddy, compiler preflight and database backups. Run `npm run test:accounts` after a build for a browser check with temporary accounts. This check uses simulated OAuth responses.

## Try it

1. Press **Run simulation**. A2 acts as a digital output. The sketch toggles it every second, and the serial monitor prints each change. Pause, resume or stop with the header controls.
2. Change both delays to 200 and run again. Verify checks the sketch without starting it. The editor compiles one sketch at a time.
3. Click the resistor to change its value or click the LED to reverse it. The inspector shows current while running. Changing electrical connections stops the run.
4. Drag the background to orbit, Shift-drag to pan, scroll to zoom, and drag boards to move them. Use the cube for a top view. Pick a tool and click two free sockets. For an LED select the anode first. Press Escape to cancel.
5. Use the project menu to rename, export, restore Blink or clear the breadboard. The current project autosaves to this browser profile and origin. Export before switching browsers or replacing a project.

## Trace and measure

On **Arduino Uno**, open the project menu and choose **D9 LED lab**. Export anything you want to keep before loading the lab. Choose **Build step by step** to add the signal jumper, 330 Ω resistor, LED and return wire, or **Open wired example** to load all four. Run compiles the sketch with the local Arduino toolchain.

1. Press **Run simulation**. D9 switches between 5 V and 0 V every 500 ms. Compare the two-second voltage trace with ON and OFF in the serial monitor. The red LED model uses a 2 V drop and 12 Ω internal resistance, so the 330 Ω branch draws about 8.77 mA when lit.
2. Press **Disconnect ground**. The tutorial allows this change during execution. The serial log continues, the LED goes dark and the cathode reads **Floating**. Select **Locate** on the warning to trace the open strip. **Connect ground** restores the circuit.
3. Change both delays to 100 ms, run again and compare the trace. To change resistance, leave Probe and select the resistor. Choose 1000 Ω, rerun and expect about 2.96 mA when lit.

On either board, choose **Probe** (waveform icon) and select a pin, hole or cable. Blue marks connected contacts, including the hidden breadboard strip. The two menus set the positive and reference contacts. The voltage is positive minus reference. The branch menu shows current magnitude through one LED or resistor. Unsafe or conflicting readings are withheld. Stop the simulation and select **Ω** to measure a resistor network. Disconnect LEDs from that network first.

**Project format.** Exports and autosaves contain version 1, the name, sketch code and circuit, with an optional lab identifier. The [project reader](src/project.ts) accepts older unversioned saves and rejects unknown versions before replacing the workspace.

### Open a project without losing the current circuit

1. Choose **Project menu → Open project** and select the exported JSON. Check the board, sketch and change counts. **Cancel import** leaves your open project intact.
2. Choose **Open local copy** to switch. Simtronix first snapshots the open project and, when changing boards, the previous autosave on the destination board. If snapshot storage fails, the switch stops. Export a backup before clearing any storage.
3. To go back, open **Projects & history → Device**. Search for “Before opening” or “Before switching”, compare the project and open the snapshot. To keep a named checkpoint, enter a name and press Enter. Export JSON for a backup outside the app.

If an autosave cannot be read, use **Recovery file → Download recovery file** to keep the original data for troubleshooting. A recovery file may need repair or a newer version of Simtronix. **Not saved** in the footer opens the reason and export action. For sketches over 32,000 characters, download the sketch and shorten it before relying on autosave.

In **Add parts**, use the arrow keys to move from search to matching parts, then Enter to select. Escape clears a populated search field. Press it again to close the picker.

Contributors can check these flows with `npm run test:local` against a running local dev server. Set `APP` to its loopback URL when using a port other than 5173.

## Oscilloscope and logic analyzer

Open **Project menu → PWM & servo lab** on either board. Export the current project first if you want to keep it. Choose **Open pulse lab** and **Run simulation**. The sketch drives an LED on channel 1 and a servo on channel 2. It runs with the local API simulator. Native board verification needs the corresponding servo library.

| Board | LED PWM | SG90 command |
| --- | --- | --- |
| Uno with modules | D5, about 977 Hz | D9, 50 Hz |
| ESP32 | IO18, 1 kHz | IO19, 50 Hz |

- In **Probe → Logic**, compare two GPIO channels. Change `analogWrite(led, 128)` to `analogWrite(led, 64)`, then rerun. The measured duty cycle falls from 50.2% to 25.1%. Change `writeMicroseconds(1500)` to `writeMicroseconds(2000)` to move the servo and lengthen the high pulse from 1.5 to 2 ms.
- **Scope** plots one digital channel at its modeled voltage relative to ground. Choose a GPIO or tap a connected jumper. Use **Meter** for two-point DC readings. A disconnected output leaves a gap. Measurements use the latest complete rising-to-rising cycle, so steady levels have no frequency.
- Select a time window from 100 µs to 5 s. Pause freezes the simulation and lets you scrub its recent history. Download the visible window as CSV with timestamps in simulated microseconds, pin names and levels. Each channel includes its initial state. Z indicates a released or unobserved signal. Stopping or restarting clears the trace.
- The buffers hold at most 4,096 transitions per pin per worker update and 16,384 per pin over five seconds. The instrument flags overflow and discards discontinuous history.

**Timing model.** Bare Uno sketches use AVR8js port transitions timestamped by the emulated 16 MHz CPU. For Uno projects with modules and all ESP32 projects, digital writes use simulated sketch time. The API model synthesizes 8-bit PWM with a 1,000 µs ESP32 period, a 1,024 µs Uno period on D5/D6 and 2,040 µs elsewhere on Uno. Servo commands repeat every 20 ms and respect the configured attachment range. Digital buttons and the IR line sensor update at runtime steps. The analyzer decodes supported digital edge sequences. Analog transients, physical jitter and exact ESP32 peripheral timing remain outside this model.

## Wiring shortcuts

- **Project menu → Tidy wires** tries alternate bends to reduce jumper overlap from above. Existing bends and module leads stay fixed. Undo restores the previous routes in one step. A visual crossing never joins wires.

- In **Select**, drag between two free sockets. The preview snaps to nearby holes and shows the five connected breadboard contacts. Green means the target is available. Red means the connection cannot be made.
- Pull either end of a jumper to move it. For a module, pull the controller plug to an available compatible GPIO. A rejected drop preserves the old connection. Changing a pin leaves your code intact, so update the pin in the sketch or generate a new example.
- Pull the middle of any cable to bend it while running. Click a jumper for exact **From** and **To** menus or to reset its bend. Module inspectors can reset all their wire bends.
- For repeated connections, choose **Connect wire**, select a color and click two sockets per jumper. Escape exits the tool. Right-click cancels a pending connection. Undo or redo a completed edit with Ctrl+Z or Ctrl+Shift+Z.

See [robotics experiments and next builds](ideas.md) for bench builds and rover experiments.

## ESP32 and interactive modules

Switch boards using the chip menu in the header. The first ESP32 project includes an HC-SR04, an SG90 servo and a DHT22. Run it immediately without installing any third-party board libraries. Select the ultrasonic sensor and move the distance slider. The sketch uses the distance in centimeters as an angle in degrees, clamped to 180°. A red LED turns on below 80 cm. The DHT22 reports temperature and humidity in the same loop, which waits 2.1 seconds between samples.

- **Add parts → Bench** searches 42 parts including the original breadboard components. Each new module claims free signal pins. Drag modules to rearrange them. Click a module to change pin assignments, remove it, or adjust its simulated inputs during a run.
- **Generate sketch** previews a new Arduino C++ example for the current module and pin assignments. It replaces the editor contents only after you select **Use sketch**. Save important edits before replacing the sketch. The generator covers modules and the starter LED circuit, not arbitrary breadboard networks.
- **Libraries** in the IDE shows required and optional packages, versions, include lines, dependency names and installation status. The list reflects both attached hardware and recognized includes. DHT sensors need the Adafruit DHT sensor library and Adafruit Unified Sensor. SG90 uses Servo on Uno and ESP32Servo on ESP32. The stepper uses Stepper. The default ultrasonic, analog and DC motor examples use board core APIs. NewPing and MQUnifiedsensor are optional. MQTT, radios and other wireless APIs are outside the runtime model.
- The **Install** actions use the local Arduino CLI and its package index, with pinned versions and explicit dependencies. The project keeps packages in `.flux/libraries`, shared between its two board workspaces. A network connection is needed for packages missing from the Arduino download cache. The compiler can read those packages, but it cannot download more while compiling.
- **Verify sketch** uses the selected native board toolchain. For ESP32, Simtronix checks that the IDE produces an actual binary for `esp32:esp32:esp32`. This can take a minute or more. The compiled ESP32 binary is not flashed or executed.

## Component catalog

**Add parts → Catalog** offers 247 entries. Five are Simtronix additions (ESP8266 NodeMCU, capacitor, GPS route replay, LoRa link and motor winding lab). The other 242 were observed in [Cirkit Designer’s public Simulation Parts picker](https://app.cirkitdesigner.com/project) with beta parts off. Select a row to place the component or start breadboard placement. The catalog includes the comment tool and board choices. The board picker sets the active Uno or ESP32 runtime. Nine placed controllers can take over sketch execution in C++ projects.

- **Bench** offers dedicated models. For example, add a 74HC86, open its truth table and generate a sketch to test every gate.
- **Catalog** offers 38 existing models or variants, 90 electrical or interactive pin models, 118 editable I/O modules and a comment tool. A pin model uses schematic terminal positions. It can have simplified behavior such as a manually adjustable sensor signal, ideal power source or relay contact.
- **Custom I/O** searches 14,131 public [component identifiers](https://docs.cirkitdesigner.com/sitemap.xml) on demand. These overlap the catalog. A source record opens a configurable breakout with four initial terminals. Check the source pinout and replace the terminal names with a space-separated list. Select a terminal to monitor it, drive LOW or HIGH, or set a voltage. These controls emulate signals manually. They do not implement a device’s internal firmware, timing or bus protocol.
- **On bench** reopens an existing catalog module, including its wiring and settings. Drag between sockets or pick a terminal and use **Connect to**. Green dots indicate occupied sockets. **Trace** opens the meter. Moves, controls, terminal definitions and wires persist with project saves and exports. Existing projects retain any legacy planning data.

### Try a working prototype

1. On the Uno, add **PIR Motion Sensor** from **Catalog**. Choose **OUT** and connect it to **D8**.
2. Choose **Generate project sketch → Use sketch → Run simulation**. The sketch prints the input level.
3. Open **Add parts → On bench → PIR Motion Sensor** and click **Drive HIGH**. The serial reading changes from 0 to 1. Use **Drive LOW** to reset it.

For a traffic light, wire R, Y and G directly to D8, D9 and D10 and connect GND to a free ground socket. Generate a fresh sketch and run to cycle the lamps. With a different controller, use free output-capable GPIOs. On the L298N, connect VS and GND to the motor supply, ENA, IN1 and IN2 directly to separate GPIOs, and OUT1 and OUT2 to the motor. The generated sketch reverses direction. The motor inspector reports terminal voltage and polarity.

The index contains public identifiers only. It cannot establish the contents of private libraries, validate dimensions or imply simulation compatibility. To refresh it, download the public sitemap and run `node scripts/index-parts.mjs /path/to/sitemap.xml`. Compare the picker separately against `src/parts-inventory.txt` and review the mapping tests. Source labels, counts and URL coverage are snapshots.

## Project tutorials

Open **Project menu → Project tutorials** for [ten detailed projects](tutorials/README.md), from a dial-controlled beacon to a line follower and a scanning robot. Preview the complete guide, start its wired project and follow six steps beside the editor. Each board remembers its own step locally. Starting or restarting saves the previous circuit and program to device history.

## Guided lessons

Choose **Project menu → Guided lessons** on Uno or ESP32. Starting a lesson saves a local snapshot of your current project under **Projects & history → Device**. Each lesson checks three steps using the circuit, sketch and live readings. Try **Find a misplaced sensor lead** to practice diagnosing, repairing and undoing a fault.

The eight lessons cover the light meter, a missing stepper winding, pin repair, sonar angle, wheel encoders, battery sag, coasting and PID tuning. Each board remembers its own unfinished lesson in the browser autosave. Reload or switch back to that board to see the next step with its previous measurements. Run the simulation again to resume live readings. The coasting exercise starts its measurement over because it needs one continuous run. **End lesson** removes the checkpoint and keeps your project.

For the pin repair lesson, **Stop and undo** returns just the sensor lead to its original pin. **Restore irL** reverses the sketch correction even after reloading clears editor history. Completion marks stay in this browser. Exports, snapshots and shared projects exclude lesson progress.

## Rover course

Open **Project menu → Projects & history → Device → Save snapshot** before replacing your circuit. Choose **Project menu → Rover course → Open rover course** on Uno or ESP32.

1. With the rover stopped, open **Course settings → Load timed course**, then **Run simulation**. The supplied sketch follows the line to the green marker. A clean finish requires no hits or line departures before crossing. The clock measures simulated time. **Restore default course** brings back the obstacle-avoidance experiment.
2. Change the camera to **Follow**. Use **Serial plotter → Wheel RPM** or **Position (cm)**. The plot holds up to 200 samples and uses the simulation clock. Select a point or use the arrow keys to inspect it across channels. **Latest** or End returns to the newest reading. The CSV includes all channels, with x and z appended in centimetres. Stop, adjust the starting pose, then run again to compare.
3. Draw a track or place obstacles from the toolbar. Set the wall position, ramp height and location, wheel radius, drag, traction, sonar angle or IR sensor spacing. Try turning motor power off on a slope. **Circuit** opens the linked bench. Use **Rover** to return.
4. In the sketch, change `kp`, `ki`, `kd` or `stopCm`. The serial output includes line error and counts from polling the two encoder signals. Short pulses can be missed during a delay. The telemetry counts signed wheel rotation directly.

**Read wheel direction.** Open the left encoder (U6) or right encoder (U7) in the parts inspector to see CLK and DT voltages. CLK is already wired to D2/D3 on Uno or IO34/IO35 on ESP32. Connect the left DT terminal to a spare input such as D13 on Uno or IO27 on ESP32. Run the rover and compare the two channels in the logic analyzer. Each wheel turn produces 20 CLK pulses. At each rising CLK edge, DT is high for forward rotation and low for reverse. Both outputs use the board logic voltage and ideal timing. The stock sketch counts CLK only.

The template binds two motors (U4/U5), a rocker (U2), two encoder outputs (U6/U7), sonar and two line sensors by stable ID. Moving the associated leads changes what the sketch can read. **Use manual sensor inputs** overrides the course for bench checks. The solver uses averaged motor voltage, first-order wheel inertia, a 15 cm axle, a traction factor and a smooth full-width ramp. Gravity acts along the heading. The sonar measures horizontal distance to obstacle footprints, with a single ray by default and an optional wider beam. Collision checks use a circular body. Charge and current are estimates. The model omits suspension, lateral slide, motor stall and detailed acoustic effects.

### Chassis and measurement

Open the two-wheel rover and stop it. Choose **Course settings → Design chassis**. Size and position up to twelve rectangular deck panels relative to the axle. In the top view the front points right. Under **Wheel drive**, choose two-wheel differential, four-wheel skid steer or a front-steered tricycle. Adjust wheelbase on the latter two and choose steering angle or a steering servo on the tricycle. Set track width, reduction, polarity, mass and friction. **Component mounts** moves the sonar origin and the battery graphic. **Use stock chassis** returns to the original model. Older saves retain their original handling until you opt in.

In **Articulated mounts → Attach component**, choose an on-bench part, set its pivot, height, arm length and angle, then select a servo to rotate it. Attach another part to that arm to move both together. In **Rover measurement run**, the scanner carries the sonar. The model rotates linked arms in the horizontal plane. It omits joint loads and collisions between arms.

Custom decks and wheels participate in obstacle checks. The drive model limits longitudinal traction, estimates contact force and distinguishes wheel odometry from actual travel. Repositioning the battery does not redistribute mass. Mounted MPU6050 readings include forward acceleration and yaw rate when scene inputs are enabled. The [motion tests](tests/chassis.test.ts) use synthetic cases. No hardware comparison is implied.

For a reproducible test, open **Projects & history → Examples → Rover measurement run**. Follow the [load sequence](ideas.md#rover-measurement-run) and pause when prompted. Open **Serial plotter**, select **Wheel slip (cm/s)** or **Contact (N)** and choose **Compare**. Select an independent numeric CSV up to 4 MiB with increasing timestamps in milliseconds and the same time origin. Use the header `ms,slip,contactForce,amps,voltage` for cm/s, newtons, amperes and volts. Review the sample counts and choose **Download errors** to save the comparison. The file is processed in this browser.

While running, choose **Serial plotter → Odometer vs travel (cm)**. Drive against a block and compare wheel travel with ground travel. Download the plot data as `rover.csv`. For a measured comparison, collect a second numeric CSV with an increasing `ms` column starting at the same event and one or more matching headers. For example, use `ms,left,right,voltage` with wheel speeds in RPM and pack voltage in volts. Leave unavailable samples empty.

```sh
node --experimental-strip-types scripts/compare-traces.mjs rover.csv measured.csv
```

The comparison interpolates simulated samples at measured timestamps within their shared interval. It reports sample count, root mean square error and maximum absolute error per channel. Compare several loads and repeat runs before changing the model.

### Scanning sonar

Open **Projects & history → Examples → Scanning sonar → Open local copy**. Run once and watch the beam, bearing and Serial Monitor. The SG90 aims left and right, then the sketch turns toward the longer range and drives a short distance. Missing echoes, equal distances or two readings under 55 cm keep the motors stopped. Stop and rerun to repeat.

Under **Course settings → Sonar mount**, choose **Fixed** or an SG90 on the bench. Clearing the breadboard keeps the sketch and course geometry and returns the mount to **Fixed**. The mount follows the simulated horn as it turns at up to 500°/s. A 90° command points ahead with zero trim. The trim adds a fixed offset. Try the fixed mount in the sample scene to get two identical readings.

To try off-center detection, stop **Scanning sonar** and set **Sonar trim** to 45°. The center ray reads 39 cm. Increase **Sonar beam width** to 30° and the beam catches the wall at 32 cm. The orange line shows the closest return inside the shaded sector. The setting is the full horizontal angle and is saved with the course. At 0° the original single ray is restored. The model uses ideal box footprints and ignores reflections, vertical clearance and signal strength.

### Battery sag

With the rover stopped, enable **Course settings → Model battery sag**. Set the starting charge and capacity, then run and adjust internal resistance. Switch motor power off and watch the voltage rise as current falls. Existing projects default to an ideal source.

For this experiment, U1’s configured voltage is its full-charge open-circuit voltage. The solver multiplies that voltage by `0.8 + 0.002 × charge_percent`, subtracts `current × resistance`, and cuts output at empty. Only the template U4/U5 motors fed through U3 contribute to estimated drain. Charge starts over on each run. The estimates omit other loads, chemistry and thermal effects and have not been calibrated against hardware.

## Devices and instruments

| Project menu | Experiment | Scope |
| --- | --- | --- |
| I²C light meter | Change the BH1750 light setting, watch the LCD and open the I²C log. Unplug SDA to see a missing acknowledgement. | Wire transfers and a simplified LCD backpack. SDA/SCL use A4/A5 on Uno and IO21/IO22 on ESP32. |
| Stepper lab | Watch the A4988 turn a bipolar motor and reverse. Remove a coil lead to stop the commanded motion. | STEP/DIR, enable, two mode bits, power and coil checks. DRV8825, TMC2208 and TMC2209 use simplified carrier models. |
| SPI matrix | Watch a diagonal move through the MAX7219 matrix. Inspect data and clock on D11/D13 or IO23/IO18. | Mode 0, MSB first, one device and latched row data. |

**Trace and probe → Logic → Decode protocol** reads CH1 data and CH2 clock for I²C or SPI. For UART, select CH1 and a matching 8N1 baud rate. SPI assumes byte alignment. Serial monitor text alone does not generate UART pin edges. Pause and shorten the capture window if the buffer fills.

The [catalog tests](tests/catalog.test.ts) check that all 118 editable I/O modules have a model description. The [model guide](MODELS.md) lists the supported operations, example pins and limits. A preview may implement just a few registers or use a simulator-specific API. The separate Custom I/O index remains manual.

| Group | What to try |
| --- | --- |
| 29 I²C devices | Try the 18 **Wire** examples for sensors, a display, expanders and a bus switch. Use the BH1750, LCD, OLED page displays, MPU6050, BMP280 temperature and identity registers, RTCs or 24LC32 memory. The [climate example](tutorials/05-climate.md) reads an SHT40 at 0x44. The [SHT40](https://sensirion.com/media/documents/33FD6951/662A593A/HT_DS_Datasheet_SHT4x.pdf#page=11) and [SHT31](https://sensirion.com/media/documents/6F2E4D12/65D612C4/HT_Datasheet_SHT3xA_DIS.pdf#page=13) models use separate measurement commands, simulated conversion delays and a checksum for each word. |
| 5 displays | Animate the SPI matrix or open **Examples → Seven-segment counter**. Select U1 under **Add parts → On bench**. The single digit, four-digit common-cathode display and two LED bars show instantaneous voltage differences of at least 2 V. These indicators draw no simulated current and do not accumulate multiplexed frames. |
| 13 motor drivers | Wire the TB6600 in common-cathode mode for full steps. Compare the four stepper carriers with DRV8833, L9110S, MX1508, DRV8871, MD10C, MDD10A, BTS7960 and VNH2SP30. DC stages use averaged PWM. Check both power and direction before testing enable inputs. |
| 10 regulators | Use fixed 7805 and AMS1117 stages or set an output voltage on adjustable models. Shared returns are required. Adjustable conversion is idealized and omits losses. |
| 8 switching and passive models | Try a BC547, PNP, MOSFET, IRF520 or ULN2003 as a threshold switch. Reverse a rectifier or vary the resistance of a force sensor or rain plate. |
| 9 controller previews | Run **ADC blink** on an Uno, Nano, Mega, Pico, NodeMCU or one of four ESP32 variants. |
| 9 digital logic models | Clock data through a 74HC595 or 74HC165, or probe decoder and flip-flop outputs. |
| 9 electrical models | Try the solder mask, two USB supplies, MB102, logic level converter, amplifier, electromagnet, encoder and servo. |
| 25 SimPort models | Open a **SimPort** example to write pixels or characters, read a sensor, exchange virtual messages, replay a route or inspect a winding. |
| 1 capacitor | Plot the voltage across a grounded capacitor in **RC charge and discharge**. |

### Running a placed controller

Open **Projects & history → Examples** and choose a board’s **ADC blink** project. The rotary sensor drives the [first modeled analog input](MODELS.md#placed-controllers) on each board. Set **Signal level** to 50% and expect about 512 counts and 465 ms per half-cycle. To activate your own board, select its original catalog module and choose **Run sketch here**. Leave the default pin labels and release manual drives first. Choose **Use main board** to return. Stop the simulation and switch to C++ before changing controllers. The rover uses its workspace board.

The previews implement GPIO, a 10-bit ADC, averaged PWM, timing and Serial with implicit power. The main board is idle while the placed controller runs. Uno, Nano, Mega and ESP32 DevKitC offer native verification with the corresponding Arduino cores installed. Pico, NodeMCU, ESP32-S3, ESP32-C3 and ESP32-C6 support API simulation only. Restart a running preview server after updating the compiler routes.

### Regulated power

Open **Projects & history → Examples → 7805 + AMS1117 regulated power**. A 9 V battery feeds a 5 V stage and a 3.3 V stage. The sketch reconstructs the final voltage from a 10 kΩ / 10 kΩ divider on A0 or IO34. Lower the battery to 7 V to see the output disappear, then restore 9 V and check for `output_V:3.30`.

The [regulator model](tests/regulator.test.ts) requires a common return and the original IN, GND and OUT labels with no manual drive. It uses the output-voltage test windows of 7.5–20 V for the [TI LM7805, section 6.6](https://www.ti.com/lit/ds/symlink/lm7800.pdf#page=6) and 4.75–12 V for the [AMS1117-3.3, page 2](https://stacktronics.com/wp-content/uploads/2024/08/AMS1117.pdf#page=2). Outside these windows the simulator releases OUT and flags the input. This simplification omits dropout curves, load limits, stability and heat dissipation.

## Code and diagnostics

- Press **Ctrl+Space** for completions and **Ctrl+F** to search. Recognized compiler locations link back to the editor. Print numbers or labeled fields such as `lux:720` for **Serial plotter**.
- Insert `simBreak();` in an API-mode C++ sketch to pause at a source line. **Step 20 ms** advances virtual time at supported yield points. Remove simulation-only calls before compiling for real hardware.
- On ESP32, switch **sketch.ino** to **main.py**. The browser loads MicroPython WebAssembly on demand. The two files save together. The simulator provides a subset of `machine.Pin`, `ADC` and `PWM`. Use `from simtronix import sleep_ms` and `await sleep_ms(50)` to yield, exchange GPIO updates and refresh inputs. This is a cooperative simulator API.
- **Project menu → Check circuit** previews default I²C connections and selected literal pin assignments, including rover sensor constants. Apply the wiring proposal as one undoable edit. For an unambiguous SG90 or DHT pin literal or a named rover sensor constant, you can also jump to the source, probe the connected lead and review a one-line diff. **Apply code edit** stops the run and changes the sketch. Undo in the editor with **Ctrl+Z**. Complex macros and ambiguous assignments require manual review.
- **Explain with local AI** optionally sends a bounded sample of Arduino code, pin measurements, connections and recent output to the local server, which queries Ollama at loopback with `llama3.2:3b`. It runs only on request. The model can confuse pin names and voltages. Check every suggestion with the probe. The text cannot apply edits.

## Projects, examples and collaboration

**Project menu → Projects & history** provides four tabs.

- **Device** saves named IndexedDB snapshots. Select one to compare code, wiring and course changes before restoring. Opening a preview preserves the displaced project in device history. Clearing browser data removes these copies.
- **Server** uses the optional sign-in setup above. Server saves are explicit. Each project keeps 20 revisions in the server database. Active editors check for new revisions every five seconds. Compare a newer version and open a merged draft for independent edits. Overlapping edits to a single part or program require manual resolution. Save the reviewed draft to publish a new revision.
- **Share** creates a compressed snapshot in the URL fragment, including the code. Anyone with the link can read it. For server projects the owner can issue a read-only link or explicitly invite signed-in editors. Revoking links prevents future access through those links. It cannot erase copies. Localhost links require access to that same server.
- **Examples** includes built-in labs for the selected board. On a configured server, signed-in authors can contribute a versioned example with a component, author and license, or withdraw it. Published examples contain the complete project. Anyone on that server can browse them. Board and component checks do not guarantee code quality. Review untrusted examples before running them. Opening a copy never runs it automatically.

### Component packages

Open **Projects & history → Examples → Component packages** or preview a shared project with an embedded package. Review the terminals, version, author and license. Install a package, then search **Add parts → Catalog**. The [adder exercise](tutorials/03-adder.md) demonstrates all eight input combinations. Removing the installation keeps copies already placed in projects.

Package files contain data only. The [verifier](src/components.ts) checks every output against an independent reference function for half-adders, full adders, two-input multiplexers, majority gates and one-bit comparators. This check covers truth tables. Author and license information is self-reported, and community sketches still require review. File imports are limited to 8 KiB and browser storage holds up to 64 installations.

## Dual motor lab

Export any work you want to keep, then choose **Project menu → Dual motor lab → Open motor lab** on Uno or ESP32. Run the supplied sketch. The rocker switch inspector shows the 6 V pack and both signed average motor voltages. Motor A receives 4 V. Motor B alternates between 2 V and −2 V every two seconds. Click **Contact closed** to cut power. Both motors show **No drive** while serial commands and PWM continue. Click **Contact open** to reconnect. Reopen the switch through **Add parts → On bench**.

To inspect the commands, probe D5 and D6 on Uno or IO25 and IO26 on ESP32. Try changing the two analogWrite values in the sketch. The simulated motor voltage scales with duty cycle. A steady digital enable still uses a HIGH threshold.

In a driver inspector, switch **Implicit logic power** to **Wired power required** to check the logic rail, motor supply and shared ground. The lab enables these checks. Other projects keep implicit logic power by default. With checks on, wire both supplies to board rails or catalog power sources and join driver GND and any source negatives to controller GND. Use **Locate** to find a missing or out-of-range supply.

| Driver | Logic supply | Motor supply used by the wired model |
| --- | --- | --- |
| [TB6612FNG](https://toshiba.semicon-storage.com/info/docget.jsp?did=10660&prodName=TB6612FNG) | 2.7–5.5 V | 2.5–13.5 V. Drive STBY HIGH to enable the bridge. |
| [L293D](https://www.ti.com/lit/ds/symlink/l293d.pdf) | 4.5–7 V | At least the logic voltage, up to 36 V. |
| [L298N](https://www.st.com/resource/en/datasheet/l298.pdf) | 4.5–7 V | At least 2.5 V above the highest control HIGH, with a 4.8 V minimum and 46 V maximum. |

These checks approximate IC operating ranges. Catalog sources are limited to 24 V. The lab uses ideal voltage sources and average drive voltages. It does not predict motor speed, current, battery life or whether a board can safely power a load.

## Simulation boundaries

| Part | Model |
| --- | --- |
| 74HC00, 02, 04, 08, 11, 32, 86 and CD4001, 4011, 4081 | All gates with digital inputs, board-level outputs, package pin numbers and ideal zero-delay behavior. Undefined inputs and conflicts are reported when reading or driving the output. Propagation delay, PWM inputs and electrical loading are outside the model. |
| NTC 10K 3950 | Ideal 10 kΩ at 25 °C with β = 3950 K, connected to ground with a 10 kΩ pull-up. The inspector shows the modeled resistance. The generated sketch estimates it from the quantized ADC reading. |
| Analog sensor | Adjustable 0–100% of the board ADC range. Probe voltage and ADC use the same normalized input. |
| Reed, toggle and rocker switches | Normally open contact with a virtual pull-up. Closing the contact gives LOW. |
| Emergency stop NC | Normally closed input. Trip opens the contact and reports HIGH. This models a signal only. A physical motor power cutoff is outside this model. |
| Pushbutton / limit switch | Active-low, with a momentary button and a lever that stays tripped until released. |
| Potentiometer / photoresistor | Normalized analog signals from 0% to 100% of the ADC range. |
| Joystick | Two independent analog axes, a self-centering drag pad and an active-low push switch. |
| IR line sensor | Manual reflectance input. The signal goes LOW below 50%. |
| RGB LED | Three separate PWM channels control the simulated LED color. |
| HC-SR04 | Adjustable 2–400 cm distance. A trigger of at least 10 µs produces one echo with 58 µs per cm. |
| DHT11 / DHT22 | Temperature and relative humidity from independent controls. The DHT API returns modeled samples without simulating the single-wire bus. |
| LM35 | A 10 mV/°C signal sampled at ideal 10-bit Uno or 12-bit ESP32 resolution. |
| MQ-2 through MQ-9 and MQ-135 | A normalized analog signal for the selected module. Raw ADC values do not represent calibrated ppm. The model omits heater cycles, gas cross-sensitivity and warm-up. |
| SG90 | Position control with finite travel time and a 0–180° range. |
| DC gearmotor | A virtual PWM/direction driver with shaft load, inertia and a nominal no-load speed of 240 rpm. |
| 28BYJ-48 | A virtual ULN2003 driver, 2,048 commanded steps per revolution in the example. No torque or missed-step simulation. |

Dedicated module leads connect directly to the controller with implicit power and ground. Catalog terminals also support jumpers between modules and breadboard strips. Analog and digital signal controls and relay logic use virtual power. Ideal H-bridge outputs require a motor supply and ground. Driver logic power can be implicit or wired. The digital model omits current limiting, diode losses, transients, PWM switching and motor torque. All sources use a common voltage reference. The added breadboards model five-hole terminal strips without side rails. Check physical pin ordering, power, voltage conversion and protection against manufacturer documentation before building hardware.

The Uno without modules runs compiled ATmega328P firmware via AVR8js. The bundled Blink firmware works without a compiler. The DC model samples GPIO output states every 20 simulated milliseconds and may miss rapid PWM edges. The probe distinguishes floating contacts, conflicting drivers and unsupported measurements from zero. Logic labels use approximate 25% and 75% supply thresholds. Pull-ups are modeled as 30 kΩ. This is a sampled DC view. The meter uses average PWM voltage in API mode. Use Scope or Logic for pulse timing.

Arduino C++ projects for ESP32 and Uno projects with modules run in **API simulation**. A sandboxed Zig C++ compiler targets WebAssembly. A worker implements GPIO, timing, serial, analog, pulse and selected library APIs. It requires WebAssembly JSPI support in the browser. This is a C++ subset with no Arduino prototype generation, hardware registers, native ESP32 instruction execution, Wi-Fi, Bluetooth or FreeRTOS scheduling. Unmodeled libraries such as MQUnifiedsensor are available for native verification only. Use **Stop** to terminate a non-yielding sketch.

The local compiler and installer are for trusted use on this Linux x86-64 workstation. Run the loopback Vite server with Bash, Bubblewrap, unprivileged user namespaces and Arduino CLI with the required board cores installed at the standard paths. A static deployment alone cannot compile sketches or install packages.

## Checks

Use `npm test`, `npm run build`, then `npm run preview`. With the server running, run `APP=http://127.0.0.1:4173/ npm run test:ui`, `npm run test:lessons`, `npm run test:lab`, `npm run test:modules` and `npm run test:tutorials` with the same APP environment variable using the printed preview address. The workbench check uses an in-memory project database. Set `CHROME_BIN` to a compatible Chromium executable or install Playwright Chromium. Set `HEADED=1` for a visible test window. Regenerate the packaged example after editing the sketch with `bash compile.sh < src/blink.ino > src/blink.hex`. See [plan.md](plan.md) for the broader roadmap.
