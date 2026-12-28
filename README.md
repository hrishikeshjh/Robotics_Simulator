# <img src="public/sim-cube.svg" width="32" alt="" /> Simtronix

A local WebGPU robotics and electronics workbench for Arduino Uno R3 and ESP32 DevKitC V4. Each board has a separate autosaved circuit and sketch.

## Run

Use Node 24 and run `npm ci` once, then `npm run webgpu` on this Linux laptop. It starts or reuses the local app at http://127.0.0.1:5173/ and opens a separate Chrome app window. Keep the server running while working. The launcher enables Vulkan for this Chrome process and prefers Intel on this dual-GPU laptop to avoid a cross-adapter texture allocation failure. Set `CHROME_BIN` or `VK_DRIVER_FILES` to override the executable or Vulkan driver. It doesn't modify your normal Chrome profile.

For other systems, use `npm run dev` and open the printed localhost URL. The footer identifies the actual renderer. The app requests WebGPU first and uses WebGL 2 if necessary. Loading includes the fonts, starter firmware, AVR worker, materials, shaders, and initial frame. No remote graphics assets are required.

## First visit

After the workbench loads, a six-step tour highlights the board picker, parts catalog, wiring tool, sketch editor, serial monitor and Run button. On a new workspace, **Run Blink** starts the included example. Use **Next**, **Back** or the arrow keys to navigate. **Skip tour** and Escape dismiss the tour. Return through **Settings → Replay guided tour**. Existing workspaces open directly on the bench.

## Sign in

**Sign in** supports Google and GitHub. Both are optional. Guest mode includes the full simulator. Circuits and sketches remain in the browser on this device, including after sign-out. On a shared computer, other people using the same browser profile can see that work. Export a project to move it between devices.

### Configure the local server

1. Use Node 24 and run `npm ci`. If `.env.local` does not exist, copy [.env.example](.env.example) to `.env.local` and set `BETTER_AUTH_SECRET` to the output of `openssl rand -hex 32`. Keep that value stable and private.
2. Register either or both providers with the URLs below. Use `http://127.0.0.1:5173` as the homepage and `BETTER_AUTH_URL`. The scheme, host and port must match the URL used to open the app.
3. Put each client ID and secret in its corresponding pair of server variables. Keep these in `.env.local` or a server secret store. Never use a `VITE_` prefix for secrets. Restart the local server, open **Sign in** and choose the configured provider. A provider without credentials shows setup help.
4. After the provider returns you to the workbench, open the account menu to verify the identity and sign out. Automatic linking between providers is disabled. Use the original provider if both accounts share an email address.

| Provider | Callback URL | Server variables |
| --- | --- | --- |
| [Google Web application](https://developers.google.com/identity/protocols/oauth2/web-server) | `http://127.0.0.1:5173/api/auth/callback/google` | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` |
| [GitHub OAuth App](https://docs.github.com/en/apps/oauth-apps/building-oauth-apps/creating-an-oauth-app) | `http://127.0.0.1:5173/api/auth/callback/github` | `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET` |

Better Auth stores accounts and seven-day sessions in SQLite under `$XDG_DATA_HOME/flux-simulator/auth` (by default `~/.local/share/flux-simulator/auth`). It encrypts provider tokens with the server secret. The browser uses an HTTP-only session cookie. The sign-in flow requests identity and email access only.

The local dev and preview servers provide the authentication routes. For a hosted deployment, mount the Node auth middleware behind HTTPS, use persistent private storage and register the hosted origin and callbacks. A static build cannot handle OAuth callbacks. Keep the local compiler and Vite server off the public internet.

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

## Oscilloscope and logic analyzer

Open **Project menu → PWM & servo lab** on either board. Export the current project first if you want to keep it. Choose **Open pulse lab** and **Run simulation**. The sketch drives an LED on channel 1 and a servo on channel 2. It runs with the local API simulator. Native board verification needs the corresponding servo library.

| Board | LED PWM | SG90 command |
| --- | --- | --- |
| Uno with modules | D5, about 977 Hz | D9, 50 Hz |
| ESP32 | IO18, 1 kHz | IO19, 50 Hz |

- In **Probe → Logic**, compare two GPIO channels. Change `analogWrite(led, 128)` to `analogWrite(led, 64)`, then rerun. The measured duty cycle falls from 50.2% to 25.1%. Change `writeMicroseconds(1500)` to `writeMicroseconds(2000)` to move the servo and lengthen the high pulse from 1.5 to 2 ms.
- **Scope** plots one digital channel at its modeled voltage relative to ground. Choose a GPIO or tap a connected jumper. Use **Meter** for two-point DC readings. A disconnected output leaves a gap. Measurements use the latest complete rising-to-rising cycle, so steady levels have no frequency.
- Select a time window from 100 µs to 5 s. Pause freezes the simulation and lets you scrub its recent history. Download the visible window as CSV with timestamps in simulated microseconds, pin names and levels. Each channel includes its initial state. Z indicates a released or unobserved signal. Stopping or restarting clears the trace.
- The buffers hold at most 2,048 transitions per pin per worker update and 16,384 per pin over five seconds. The instrument flags overflow and discards discontinuous history.

**Timing model.** Bare Uno sketches use AVR8js port transitions timestamped by the emulated 16 MHz CPU. For Uno projects with modules and all ESP32 projects, digital writes use simulated sketch time. The API model synthesizes 8-bit PWM with a 1,000 µs ESP32 period, a 1,024 µs Uno period on D5/D6 and 2,040 µs elsewhere on Uno. Servo commands repeat every 20 ms and respect the configured attachment range. Digital buttons and the IR line sensor update at runtime steps. Bus decoding, analog transients, physical jitter and exact ESP32 peripheral timing remain outside this model.

## Wiring shortcuts

- **Project menu → Tidy wires** tries alternate bends to reduce jumper overlap from above. Existing bends and module leads stay fixed. Undo restores the previous routes in one step. A visual crossing never joins wires.

- In **Select**, drag between two free sockets. The preview snaps to nearby holes and shows the five connected breadboard contacts. Green means the target is available. Red means the connection cannot be made.
- Pull either end of a jumper to move it. For a module, pull the controller plug to an available compatible GPIO. A rejected drop preserves the old connection. Changing a pin leaves your code intact, so update the pin in the sketch or generate a new example.
- Pull the middle of any cable to bend it while running. Click a jumper for exact **From** and **To** menus or to reset its bend. Module inspectors can reset all their wire bends.
- For repeated connections, choose **Connect wire**, select a color and click two sockets per jumper. Escape exits the tool. Right-click cancels a pending connection. Undo or redo a completed edit with Ctrl+Z or Ctrl+Shift+Z.

See [robotics experiments and next builds](ideas.md) for six projects and the proposed line-following rover.

## ESP32 and interactive modules

Switch boards using the chip menu in the header. The first ESP32 project includes an HC-SR04, an SG90 servo and a DHT22. Run it immediately without installing any third-party board libraries. Select the ultrasonic sensor and move the distance slider. The sketch uses the distance in centimeters as an angle in degrees, clamped to 180°. A red LED turns on below 80 cm. The DHT22 reports temperature and humidity in the same loop, which waits 2.1 seconds between samples.

- **Add parts → Bench** searches 42 parts including the original breadboard components. Each new module claims free signal pins. Drag modules to rearrange them. Click a module to change pin assignments, remove it, or adjust its simulated inputs during a run.
- **Generate sketch** previews a new Arduino C++ example for the current module and pin assignments. It replaces the editor contents only after you select **Use sketch**. Save important edits before replacing the sketch. The generator covers modules and the starter LED circuit, not arbitrary breadboard networks.
- **Libraries** in the IDE shows required and optional packages, versions, include lines, dependency names and installation status. The list reflects both attached hardware and recognized includes. DHT sensors need the Adafruit DHT sensor library and Adafruit Unified Sensor. SG90 uses Servo on Uno and ESP32Servo on ESP32. The stepper uses Stepper. The default ultrasonic, analog and DC motor examples use board core APIs. NewPing and MQUnifiedsensor are optional. MQTT, radios and other wireless APIs are outside the runtime model.
- The **Install** actions use the local Arduino CLI and its package index, with pinned versions and explicit dependencies. The project keeps packages in `.flux/libraries`, shared between its two board workspaces. A network connection is needed for packages missing from the Arduino download cache. The compiler can read those packages, but it cannot download more while compiling.
- **Verify sketch** uses the selected native board toolchain. For ESP32, Simtronix checks that the IDE produces an actual binary for `esp32:esp32:esp32`. This can take a minute or more. The compiled ESP32 binary is not flashed or executed.

## Component catalog

**Add parts → Catalog** opens the 242 entries observed in [Cirkit Designer’s public Simulation Parts picker](https://app.cirkitdesigner.com/project) with beta parts off. Select a row to place the component or start breadboard placement. The catalog includes the comment tool and board choices. The board picker sets the active Uno or ESP32 runtime. Additional controllers placed from the catalog are editable I/O modules.

- **Bench** offers dedicated models. For example, add a 74HC86, open its truth table and generate a sketch to test every gate.
- **Catalog** offers 38 existing models or variants, 90 electrical or interactive pin models, 113 editable I/O modules and a comment tool. A pin model uses schematic terminal positions. It can have simplified behavior such as a manually adjustable sensor signal, ideal power source or relay contact.
- **Custom I/O** searches 14,131 public [component identifiers](https://docs.cirkitdesigner.com/sitemap.xml) on demand. These overlap the catalog. A source record opens a configurable breakout with four initial terminals. Check the source pinout and replace the terminal names with a space-separated list. Select a terminal to monitor it, drive LOW or HIGH, or set a voltage. These controls emulate signals manually. They do not implement a device’s internal firmware, timing or bus protocol.
- **On bench** reopens an existing catalog module, including its wiring and settings. Drag between sockets or pick a terminal and use **Connect to**. Green dots indicate occupied sockets. **Trace** opens the meter. Moves, controls, terminal definitions and wires persist with project saves and exports. Existing projects retain any legacy planning data.

### Try a working prototype

1. On the Uno, add **PIR Motion Sensor** from **Catalog**. Choose **OUT** and connect it to **D8**.
2. Choose **Generate project sketch → Use sketch → Run simulation**. The sketch prints the input level.
3. Open **Add parts → On bench → PIR Motion Sensor** and click **Drive HIGH**. The serial reading changes from 0 to 1. Use **Drive LOW** to reset it.

For a traffic light, wire R, Y and G directly to D8, D9 and D10 and connect GND to a free ground socket. Generate a fresh sketch and run to cycle the lamps. With a different controller, use free output-capable GPIOs. On the L298N, connect VS and GND to the motor supply, ENA, IN1 and IN2 directly to separate GPIOs, and OUT1 and OUT2 to the motor. The generated sketch reverses direction. The motor inspector reports terminal voltage and polarity.

The index contains public identifiers only. It cannot establish the contents of private libraries, validate dimensions or imply simulation compatibility. To refresh it, download the public sitemap and run `node scripts/index-parts.mjs /path/to/sitemap.xml`. Compare the picker separately against `src/parts-inventory.txt` and review the mapping tests. Source labels, counts and URL coverage are snapshots.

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

ESP32 projects and Uno projects with modules run in **API simulation**. A sandboxed Zig C++ compiler targets WebAssembly. A worker implements GPIO, timing, serial, analog, pulse and selected library APIs. It requires WebAssembly JSPI support in the browser. This is a C++ subset with no Arduino prototype generation, hardware registers, native ESP32 instruction execution, Wi-Fi, Bluetooth or FreeRTOS scheduling. Unmodeled libraries such as MQUnifiedsensor are available for native verification only. Use **Stop** to terminate a non-yielding sketch.

The local compiler and installer are for trusted use on this Linux x86-64 workstation. Run the loopback Vite server with Bash, Bubblewrap, unprivileged user namespaces and Arduino CLI with the required board cores installed at the standard paths. A static deployment alone cannot compile sketches or install packages.

## Checks

Use `npm test`, `npm run build`, then `npm run preview`. Regenerate the packaged example after editing the sketch with `bash compile.sh < src/blink.ino > src/blink.hex`. See [plan.md](plan.md) for the broader roadmap.
