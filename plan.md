# Simtronix — robotics simulator product and engineering plan

**Next release** — [₹0 public beta checklist](LAUNCH.md) covers browser-only simulation, local saves, Cloudflare Pages and the checks to pass before launch.

Build a virtual electronics workbench where a user can place parts on a breadboard, wire a circuit, write Arduino C++ in a side-by-side IDE, and run the result. The rover template closes the loop between the circuit, the running program and a 3D course.

**Available today.** Simtronix includes a WebGPU bench with a WebGL 2 fallback, Arduino Uno and ESP32 workspaces, 42 bench parts, a C++ editor, library management, generated sketches, serial I/O, local autosave and project import/export. Users can route jumpers, trace electrical connections, inspect modeled GPIO levels, and measure voltage, current and passive resistance. The Uno project menu includes an interactive D9 LED lab. See the [current simulation limits](README.md#simulation-boundaries) and [working experiments](ideas.md#try-these-on-the-bench-today).

**Component coverage.** All 242 observed entries in the [catalog](README.md#component-catalog) now have a placement action. ESP8266 NodeMCU, a capacitor, GPS route replay, a LoRa link and the motor winding lab bring the total to 247. These include 38 existing models or variants, 90 pin models, 118 editable I/O modules and a comment tool. The separate documentation index offers configurable I/O under 14,131 public source IDs. Users can connect catalog terminals, apply signals, probe nets, run generated sketches and save their wiring. The [prototype tests](tests/blocks.test.ts) exercise placement, persistence, breadboards, GPIO readings and an ideal motor driver.

**Catalog fidelity.** All 118 editable catalog modules now offer [selected operations](MODELS.md). The separate Custom I/O index supplies manual breakouts. Preserve the difference between a verified pinout, a selected register model and a simulation-only API. Physical footprints, hardware timing and vendor libraries still need independent validation per variant.

**Instrument milestone.** Both boards support the [PWM and servo lab](README.md#oscilloscope-and-logic-analyzer). Compare pulse widths in the two-channel logic analyzer, pause and inspect a capture, or export its visible transitions. The [D9 lab](README.md#trace-and-measure) covers the DC probe and missing-ground diagnosis.

**Motor power milestone.** The [dual motor lab](README.md#dual-motor-lab) demonstrates two independently controlled PWM channels, direction reversal and a live motor supply cutoff on both boards. L293D, L298N and TB6612FNG offer optional checks for supply voltage and common ground. [Regression tests](tests/motorLab.test.ts) cover relay switching, power faults, saved state and continued controller pulses during cutoff.

**Rover milestone.** The [rover course](README.md#rover-course) connects both motors, encoders and three scene sensors to the Uno or ESP32 sketch. [Rover tests](tests/rover.test.ts) exercise motor cutoff, turns, slopes, sensor mounts, timed finishes and save/load.

**Next validation work.** Compare motor speed, supply current and sensor readings with physical reference circuits. Use the [rover comparison workflow](README.md#chassis-and-measurement) to record errors against independent measurements. The current [device limits](README.md#devices-and-instruments) apply to all examples.

**First public release** — Support the Arduino Uno R3 and a clearly labeled ESP32-DevKitC V4 preview. Both must run interactive breadboard projects. Track the Uno milestone separately so ESP32 runtime work can start early without delaying the first usable build.

## 1. The workbench

Start with a desktop browser app. Open directly into a project with a blank bench and an option to load a working example. Keep the circuit visible while code is edited and compiled.

```text
 Project ▾    Save    Undo  Redo       Uno R3 ▾     Verify    ▶ Run    Pause    Reset
┌───────────────┬──────────────────────────────────────┬────────────────────────────┐
│ Search parts  │  Top view / Orbit       Fit  +  −   │ sketch.ino       + File    │
│               │                                      │                            │
│ Boards        │    ┌─────────┐    ┌──────────────┐   │ void setup() {             │
│ Breadboards   │    │   Uno   │────│  Breadboard  │   │   pinMode(9, OUTPUT);      │
│ LEDs          │    │         │────│  R1    LED1  │   │ }                          │
│ Resistors     │    └─────────┘    └──────────────┘   │                            │
│ Inputs        │                                      │ void loop() { … }          │
│               │                                      ├────────────────────────────┤
│ Selected R1   │  Probe D9    5.0 V     t = 1.25 s    │ Serial  /  Build  /  Issues│
│ Value  330 Ω  │                                      │                            │
└───────────────┴──────────────────────────────────────┴────────────────────────────┘
```

- **Place parts.** Drag from the searchable library or select a part and click to place. Show a preview of all occupied holes. Snap each lead to a valid contact, prevent double occupancy, and support rotate, duplicate, delete, and undo.
- **Wire precisely.** Click two pins or holes to connect them. Allow bends, wire colors, and rerouting. Hovering a hole highlights its entire electrical connection, including hidden breadboard strips. Crossing wires never connect automatically.
- **See the real layout.** Use one scene with an orthographic top view for wiring and an orbit camera for inspection. Model board dimensions, header spacing, printed pin labels, resistor bands, LED polarity, and lead positions. Fade obstructing wires on selection. Keep labels legible at different zoom levels.
- **Write and debug.** Give the right pane a resizable editor with file tabs, syntax highlighting, search, Arduino snippets, and clickable build errors. Include serial input and output with timestamps. Clicking a circuit warning focuses the relevant pins and explains a fix.
- **Run experiments.** Verify compiles only. Run builds the current revision and starts from reset. Pause freezes simulated time. Step advances a fixed interval. Allow live button presses and knob movement. Wiring or code edits mark the run stale until restarted.
- **Keep work.** Autosave locally, support named projects, and export/import a portable project file. Include keyboard controls, visible focus, text labels for signal states, and alternatives to red/green indicators.

## 2. First working project

Choose **Build step by step** to assemble this fixture or **Open wired example** to start measuring immediately. It uses D9 and a 500 ms delay. The bundled Blink project uses A2 and a one-second delay.

1. Use the Uno R3 and the mini breadboard with all parts cleared. Connect **D9 → a10**.
2. Insert a **330 Ω** resistor from **b10 to b14**, then a red LED with its **anode at c14** and **cathode at c16**. Connect **a16 → GND**. Holes a–e on each numbered row share a strip.
3. Type the sketch below, press Run, and probe the LED branch.

```cpp
const int led = 9;

void setup() {
  pinMode(led, OUTPUT);
  Serial.begin(9600);
}

void loop() {
  digitalWrite(led, HIGH);
  Serial.println("ON");
  delay(500);
  digitalWrite(led, LOW);
  Serial.println("OFF");
  delay(500);
}
```

**What should happen**

| Change | Observable result |
| --- | --- |
| Run as written | The LED and serial log agree. One full cycle takes about one simulated second. |
| Change both delays to 100 ms | The LED completes about five cycles per simulated second. |
| Increase resistance to 1 kΩ | Current falls and the LED dims. Timing stays the same. |
| Reverse the LED or remove ground | The LED goes dark while the sketch keeps printing. The inspector identifies the fault. |
| Bypass the resistor | Flag excessive current or an unprotected LED. Suppress any misleading current estimate outside the model’s range. |
| Save, close, and reopen | The circuit, part values, wire routes, board selection, and source files are restored. |

For a simple reference calculation, assume a 5 V high output and a red LED with a fixed 2 V forward drop. Expect roughly **9.1 mA** at 330 Ω and **3 mA** at 1 kΩ. The implemented model adds 12 Ω of internal LED resistance, giving **8.77 mA** and **2.96 mA** respectively. The probe displays the LED assumptions. Actual hardware varies.

## 3. Architecture

Keep the project data independent of the graphics and emulator. A headless test must be able to load the same project as the editor, run a sketch, press a button at a known time, and inspect pin transitions.

| Layer | Proposed implementation | Responsibility |
| --- | --- | --- |
| Workspace | TypeScript, React, Vite, CodeMirror | Layout, project commands, code, diagnostics, serial monitor |
| Graphics | Three.js with procedural models, WebGPU and a WebGL 2 fallback | Cameras, picking, snapping, wire paths, material and light changes |
| Project model | Validated JSON, localStorage, IndexedDB snapshots and optional SQLite revisions | Stable part and terminal IDs, placements, connections, files, board profile, dependency versions |
| Build service | Isolated Arduino CLI jobs with pinned board cores and libraries | Compile sketches, return firmware and source locations, cache identical builds |
| Simulation | TypeScript Web Worker with a board adapter and circuit solver | Virtual clock, firmware execution, pin states, electrical calculations, event traces |
| Robot world | Three.js with differential drive and a height profile | Wheel inertia, slope, collisions, track and obstacle sampling |

### Data flow

```text
Source files + board profile → isolated compiler → firmware or build errors
                                                          ↓ on success
Parts + wire endpoints → electrical nets ↔ circuit solver ↔ board runtime
                                                ↕               ↓
                                   user inputs / physics    serial output
                                                ↓
                                   scene, probes, warnings
```

- Represent a wire by its two terminal IDs and optional bend points. Store physical placement separately. Derive connectivity from the breadboard definition, inserted leads, and wire endpoints. Moving the camera cannot change the circuit.
- Define each component with a footprint, terminal map, editable values and units, electrical behavior, visual model, limits, and test fixtures. Give each breadboard model an explicit map of rail breaks and center gaps. Validate model and pin alignment before adding a part to the library.
- Advance firmware and peripheral events on one virtual clock. Resolve changed connections and feed input levels back before the next dependent read. Batch display updates separately so a slow frame cannot erase a short pulse. Record external inputs with timestamps for replay.
- Run builds in disposable, network-disabled workers with read-only toolchains, restricted file paths, CPU, memory, time, and output limits. Accept only approved dependencies. Discard outdated build results. Explain when source leaves the browser and avoid retaining private sketches in shared caches.

## 4. Simulation fidelity

### Board support

| Target | Execution strategy | Release test |
| --- | --- | --- |
| Arduino Uno R3, ATmega328P | Compile with Arduino CLI for `arduino:avr:uno`. Run HEX in AVR8js for breadboard-only circuits. Projects with interactive modules currently use the WebAssembly API runtime. | Blink, button with internal pull-up, serial echo, and a potentiometer controlling PWM brightness all pass. |
| ESP32-DevKitC V4, ESP32-WROOM-32 | Test a limited Arduino C++ compatibility runtime first. Compile supported sketches to WebAssembly with a small Arduino API layer. Bind GPIO, timing, and serial calls to the simulation engine. Make `delay()` yield to the virtual clock. Verify separately with the actual ESP32 toolchain. | A 3.3 V project drives an external LED on GPIO18, reads a button on GPIO19, and prints changes. Unsupported calls produce clear diagnostics. |

The ESP32 preview runs a subset of Arduino APIs. Label the execution mode in the IDE and distinguish **board compilation** from **simulation compatibility**. Test the compatibility layer against a physical board. Use interruptible execution so a sketch with an infinite loop cannot freeze the workspace. Investigate native firmware emulation separately. Espressif’s [QEMU feature matrix](https://github.com/espressif/esp-toolchain-docs/blob/main/qemu/README.md) lists GPIO matrix and IOMUX as unsupported, so booting firmware alone does not prove that a breadboard will work.

### Electrical behavior

1. **Connectivity.** Group ideal conductors into electrical nets. Keep resistors, LEDs, and other loads between nets. Check for shorted supplies, conflicting outputs, floating inputs, and missing return paths.
2. **Voltage and current.** Start with DC nodal analysis for resistors, potentiometers, sources, and pull-ups. Use a piecewise-linear LED model. Apply board-specific input thresholds, supply voltages, and pin limits. Report unknown or unsupported states when a circuit cannot be solved reliably.
3. **Time-dependent signals.** Preserve PWM edges for devices that read timing. Average LED current over a short display window for brightness. Sample the potentiometer voltage when firmware requests an ADC conversion.
4. **Transient and peripheral models.** The [model guide](MODELS.md) covers grounded RC networks, switched winding decay, controller compatibility, selected bus operations and virtual links. Leave RF behavior, thermal damage, arbitrary analog circuits, and full ESP32 Wi-Fi, Bluetooth, and RTOS behavior outside the first release.

## 5. From circuits to robots

Build one **two-wheel rover** before offering a general robot designer. Use the same chassis for a line-following track and an obstacle-avoidance course.

- Add a motor driver, two geared DC motors, a battery, wheels, a chassis, and a forward-facing distance sensor. Expose motor direction, gear ratio, wheel radius, and sensor mounting position.
- Bind each electrical part to its mechanical counterpart by ID. The sketch drives the motor driver through direction and PWM pins. The driver applies motor torque to wheel joints. The physics engine advances the chassis against the floor and obstacles.
- Convert distance queries into timed sensor pulses that the sketch can read. Synchronize fixed physics steps with the circuit clock and schedule pulse edges at finer resolution. Show wheel speed, distance, and pin traces beside the running code.
- **Acceptance test** — Drive toward a wall, stop at a programmed threshold, then turn. Moving the wall or changing the threshold must change the trajectory. Disconnecting a motor must change the result without editing the sketch.

## 6. Feature roadmap

**Build order.** Start with wire tracing and live probes. Add motor drivers and explicit power connections, then get a two-wheel robot moving. Give it a 3D course that determines sensor readings. Use repeatable courses to test autonomous behavior and AI-assisted debugging. The broader parts catalog can grow alongside these milestones.

### Phase 1 — Wiring and diagnostic instruments

- [x] **Trace and organize wires.** Select a jumper or use Probe on a socket to highlight the full electrical connection and dim unrelated cables. **Tidy wires** reduces top-view jumper overlap, preserves existing bends and keeps crossings electrically separate.
- [x] **Inspect live pins.** Display GPIO mode, logic state and modeled voltage on the board. Identify floating pins and unsupported measurements explicitly.
- [x] **Add a virtual multimeter.** Measure voltage between two probes, current magnitude through a resistor or LED, and resistance across an unpowered resistor network.
- [x] **Plot slow signals.** The probe displays two simulated seconds of differential voltage samples. Short pulses may be missed.
- [x] **Add an oscilloscope and logic analyzer.** Plot digital GPIO voltage, compare two channels, inspect PWM duty cycle and servo high time, and export timestamped edges. Distinguish AVR clock capture from modeled API timing.
- [x] **Decode buses.** Read I²C addresses and ACKs, mode 0 MSB-first SPI bytes and UART 8N1 from sampled pin transitions.
- [x] **Locate modeled circuit faults.** Trace conflicting drivers, missing LED returns, reversed LEDs, unsafe branch currents and 5 V signals on ESP32 GPIO. Each warning points to an affected contact.
- [x] **Locate a servo pin mismatch.** When one commanded servo pin and one SG90 differ, show both pins and locate the physical signal lead.
- [x] **Extend pin diagnostics.** Check DHT and servo literal assignments, I²C routing and named rover sonar and left/right IR leads. Flag ambiguous cases for review.

**Acceptance test.** Run the [D9 tutorial](#2-first-working-project), trace the return path, disconnect ground and locate the break without moving a part. Restore the wire and confirm that the meter, waveform and serial output agree. Flag a modeled 5 V signal connected to a 3.3 V-only input.

### Phase 2 — Hardware and power

**Implemented.** The prewired examples cover the TB6612FNG, switched power, common ground, a bipolar stepper, I²C light sensing, an LCD and an SPI matrix. Legacy implicit power remains supported. The rover estimates battery charge and motor load. The [regulated power example](README.md#regulated-power) chains a 7805 and AMS1117 with a shared return and monitors the result through the ADC. The [nine placed controller previews](README.md#running-a-placed-controller) run ADC blink projects. New models include switched outputs, a rectifier, solar illumination, adjustable converters, a humidity alarm and segment displays. Use the winding example to compare flyback clamps. TFT pixel buffers and virtual radio links use the SimPort API. Vendor command streams and radio propagation remain outside these previews.

| Group | Modeled examples | First experiment |
| --- | --- | --- |
| Motor drivers | TB6612FNG, L298N, L293D, A4988 | Reverse one of two DC motors independently, then test step and direction control on a stepper. |
| Power | Battery packs, voltage regulators, solar panels | Change motor load and observe supply voltage, current draw and remaining charge. |
| Electronics | Capacitors, transistors, MOSFETs, diodes, relays | Switch a motor and compare the modeled turn-off transient with and without a flyback diode. |
| Controllers | Arduino Nano, Arduino Mega, ESP8266, Raspberry Pi Pico | Port Blink and an analog input example, documenting pin, compiler and runtime differences. |
| Sensors | MPU6050, BMP280, PIR, flame, soil moisture, rain | Read motion and atmospheric data over I²C, then build a threshold alarm. |
| Displays | OLED, LCD 16×2, TFT, seven-segment | Show a live sensor reading and diagnose an incorrect I²C address. |
| Communication | Bluetooth, RFID, GPS, LoRa | Exchange simulated messages, present a virtual tag and replay a GPS route. Document radio-model limits. |

**Acceptance test.** Drive two motors at different speeds, disconnect the driver supply and identify the missing connection. Restore power and verify that an older project using implicit power still runs unchanged.

### Phase 3 — Robots in a 3D environment

- [x] Supply a prewired two-wheel rover with a saved start pose, wheel radius, sonar angle and IR spacing and offset.
- [x] Support [custom differential-drive chassis](README.md#chassis-and-measurement) assembled from rectangular panels, adjustable wheel tracks and repositionable sonar and battery mounts.
- [x] Attach bench components to linked planar arms, rotate them with servos and select differential, four-wheel skid or front-steered tricycle drive. The [chassis editor](README.md#chassis-and-measurement) models placement and sensor poses. Arm loads and joint collisions are outside this model.
- [x] Draw tracks, move a wall, place blocks and adjust a full-width ramp. Model longitudinal gravity, wheel inertia, traction, collisions, load and battery drain.
- [x] Add [opt-in battery sag](README.md#battery-sag) with estimated current, resistance, capacity and initial charge for the template motor circuit.
- [x] Mount the HC-SR04 on an SG90 and [choose the clearer side](README.md#scanning-sonar) from measured scene distances on Uno and ESP32.
- [x] Run a [repeatable simulated measurement sequence](ideas.md#rover-measurement-run), compare a local CSV and export sample counts, RMSE and peak absolute errors.
- [ ] Validate dynamic wheel slip, contact forces and battery sag against hardware. Requires independent timestamped measurements with matching geometry, surface, drive commands and pack settings. Synthetic regression fixtures only test the comparison software.
- [x] Sample each IR location and calculate range against scene obstacles. Keep manual inputs available for bench tests.
- [x] Read encoder signals, plot RPM and position, tune PID gains in the sketch and score timed runs, departures and collisions.

**Acceptance test.** Replay the same course from a saved pose. Moving a wall must change the sonar reading and stopping point. Increasing drag on one wheel must change the trajectory, and a tuned controller should reduce the measured steering error.

### Phase 4 — IDE and assisted debugging

- [x] Add board-aware completion, snippets, project templates and an independent ESP32 MicroPython runtime with a GPIO example.
- [x] Add serial plotting, API C++ source breakpoints and simulation-clock stepping at cooperative yield points.
- [x] Preview an undoable wiring proposal for selected device and sketch patterns. Show blocked or ambiguous connections.
- [x] Offer optional local AI explanations based on connections, measured values, pulse statistics and recent output. Keep automatic wiring proposals separate from model text.
- [x] Preview source diffs for supported sensor and servo pin corrections, link to the sketch and probe, and allow editor undo. Local AI explanations remain read-only.

**Acceptance test.** Open a rover template with an incorrect sensor pin, reproduce the fault, inspect the evidence, apply a proposed correction and rerun the same course. Undo must restore the original project.

### Phase 5 — Collaboration and learning

- [x] Save named snapshots in IndexedDB and keep the last 20 server revisions with comparison and restore.
- [x] Share snapshot copies or revocable read links. Invite signed-in editors, notify them of saved revisions and merge independent edits into a draft.
- [x] Exchange free versioned component examples on a configured server with author, license, target board, part validation and a preview. Built-in examples work offline after setup.
- [x] Install [data-only logic packages](README.md#component-packages) from files and project previews. Check all input combinations against independent reference logic for five models. Community programs still require review.
- [x] Provide [ten project tutorials](tutorials/README.md) with circuit templates, six steps per project, a recovery snapshot and a board-local bookmark.
- [x] Provide an interactive LED tutorial and a timed rover challenge with a saved starting pose and clean-finish scoring.
- [x] Resume an unfinished lesson from each board’s local autosave after a reload or board switch. Repeat measurements that require continuous movement.
- [x] Ship [eight guided lessons](README.md#guided-lessons) with automatic checks, a snapshot before each lesson and completion tracking on this device.

**Acceptance test.** Share a challenge with a second user. They can run it and save a copy without modifying the original. Invited editors can collaborate, resolve overlapping changes and restore an earlier version.

### Account setup and deployment

- [x] Provide dedicated sign-in, guest setup, optional education and experience questions, four engineer portraits and a resumable guided tour.
- [x] Store signed-in profiles with server projects and restrict the administrative dashboard and session revocation to verified allowlisted accounts.
- [x] Supply a production server, [deployment and backup instructions](DEPLOY.md), and isolated browser checks of the account lifecycle.

**Launch checks.** Register live OAuth clients and the final HTTPS hostname. Exercise real provider sign-in, restore a backup and test the target infrastructure under expected concurrency before opening public access.

## 7. Quality checks and delivery

Use a fixed reference laptop and browser for benchmarks. Initial targets are **60 frames per second** while moving the camera, **under 100 ms** from a button press to visible feedback, and **at least 1× simulated speed** for an Uno benchmark with 20 components and 30 wires. Display actual simulation speed when the device falls behind.

- Test breadboard strip boundaries, rail splits, reversed LEDs, resistor networks, floating pins, and voltage conflicts without rendering. Compare representative voltage and timing traces with physical builds before claiming hardware accuracy.
- Run browser tests for wiring, editing, build errors, pause/reset, save/reload, and importing older project versions. Check that invalid imports and cancelled builds preserve unsaved work.
- Keep original or appropriately licensed assets, record their sources, and verify board footprints against the [Uno R3 pinout](https://docs.arduino.cc/static/c57a658e0f7afad334f6f73e82dfd83d/A000066-full-pinout.pdf) and [ESP32-DevKitC guide](https://docs.espressif.com/projects/esp-dev-kits/en/latest/esp32/esp32-devkitc/user_guide.html).

### Engineering checkpoints

- [x] Reuse the circuit solver’s connectivity rules for wire highlighting. Test center gaps, wire crossings and separate ground pins.
- [x] Expose probe readings for solved connections and distinguish a floating signal from a measured zero.
- [x] Define the project schema and create a fixture for the D9 circuit above.
- [x] Compile the example using [Arduino CLI](https://arduino.github.io/arduino-cli/dev/commands/arduino-cli_compile/) and capture D9 edges and UART bytes with [AVR8js](https://github.com/wokwi/avr8js).
- [x] Compute the LED current from the fixture and prove that removing ground extinguishes it while UART continues.
- [x] Run the ESP32 GPIO18/GPIO19 experiment and record compatibility gaps.
- [x] Connect the tested simulation to the editable bench and side IDE. Use the same fixture for the first interactive tutorial.

The [probe regression suite](tests/probe.test.ts) compiles the D9 sketch with Arduino CLI, samples AVR GPIO every 20 ms, and checks UART output. The ESP32 experiment runs compiled WebAssembly with an active-low GPIO19 button and GPIO18 LED. It confirms the API model only. Native ESP32 execution and physical timing validation remain open. The [signal tests](tests/signals.test.ts) cover AVR timer transitions, API sketch timing, PWM, servo pulses, digital inputs and buffer overflow.

- [x] Capture rising and falling edges in the AVR and API runtimes and bound the trace buffer.
- [x] Measure pulse width and duty cycle for PWM and servo examples while running and paused.

### Daily development workflow

The local Codex automation is scheduled for **10:00 AM IST daily**. Check recent changes and reproduce user-facing bugs first. Advance the next roadmap item in a small, testable increment. Protect unpublished work and preserve compatibility with saved projects.

Run `npm test` and `npm run build`, exercise affected UI flows, and review the diff for unrelated files or private data. Push verified changes to [main](https://github.com/hrishikeshjh/Robotics_Simulator/tree/main) and confirm the remote commit. Report the commit links, how to try the change and any remaining limitations. If verification fails, keep the change unpublished and report the blocker.
