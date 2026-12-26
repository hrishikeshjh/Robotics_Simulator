# Robotics Simulator — product and engineering plan

Build a virtual electronics workbench where a user can place parts on a breadboard, wire a circuit, write Arduino C++ in a side-by-side IDE, and run the result. The same project should eventually drive a robot in a 3D world where motion changes sensor readings and those readings affect the next decision in code.

**First user milestone** — A user builds a blinking LED from an empty bench, changes the timing in code, and diagnoses a wiring fault without leaving the workspace.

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

Use this as a tutorial, a repeatable integration test, and a way to judge whether the simulator feels useful.

1. Place a USB-powered Uno R3 and a half-size breadboard with numbered rows. Connect **D9 → a10**.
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

For a simple reference calculation, assume a 5 V high output and a red LED with a fixed 2 V forward drop. Expect roughly **9.1 mA** at 330 Ω and **3 mA** at 1 kΩ. Display the assumptions beside the probe. Actual hardware varies.

## 3. Architecture

Keep the project data independent of the graphics and emulator. A headless test must be able to load the same project as the editor, run a sketch, press a button at a known time, and inspect pin transitions.

| Layer | Proposed implementation | Responsibility |
| --- | --- | --- |
| Workspace | TypeScript, React, Vite, Monaco Editor | Layout, project commands, code, diagnostics, serial monitor |
| Graphics | Three.js with glTF models and instanced geometry | Cameras, picking, snapping, wire paths, material and light changes |
| Project model | Versioned JSON, schema validation, IndexedDB | Stable part and terminal IDs, placements, connections, files, board profile, dependency versions |
| Build service | Isolated Arduino CLI jobs with pinned board cores and libraries | Compile sketches, return firmware and source locations, cache identical builds |
| Simulation | TypeScript Web Worker with a board adapter and circuit solver | Virtual clock, firmware execution, pin states, electrical calculations, event traces |
| Robot world | Rapier 3D physics in a later phase | Rigid bodies, joints, wheel contact, obstacles, sensor queries |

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
| Arduino Uno R3, ATmega328P | Compile with Arduino CLI for `arduino:avr:uno`. Load the sketch HEX into AVR8js. Connect GPIO, timers, UART, and ADC to the circuit engine. | Blink, button with internal pull-up, serial echo, and a potentiometer controlling PWM brightness all pass. |
| ESP32-DevKitC V4, ESP32-WROOM-32 | Test a limited Arduino C++ compatibility runtime first. Compile supported sketches to WebAssembly with a small Arduino API layer. Bind GPIO, timing, and serial calls to the simulation engine. Make `delay()` yield to the virtual clock. Verify separately with the actual ESP32 toolchain. | A 3.3 V project drives an external LED on GPIO18, reads a button on GPIO19, and prints changes. Unsupported calls produce clear diagnostics. |

The ESP32 preview runs a subset of Arduino APIs. Label the execution mode in the IDE and distinguish **board compilation** from **simulation compatibility**. Test the compatibility layer against a physical board. Use interruptible execution so a sketch with an infinite loop cannot freeze the workspace. Investigate native firmware emulation separately. Espressif’s [QEMU feature matrix](https://github.com/espressif/esp-toolchain-docs/blob/main/qemu/README.md) lists GPIO matrix and IOMUX as unsupported, so booting firmware alone does not prove that a breadboard will work.

### Electrical behavior

1. **Connectivity.** Group ideal conductors into electrical nets. Keep resistors, LEDs, and other loads between nets. Check for shorted supplies, conflicting outputs, floating inputs, and missing return paths.
2. **Voltage and current.** Start with DC nodal analysis for resistors, potentiometers, sources, and pull-ups. Use a piecewise-linear LED model. Apply board-specific input thresholds, supply voltages, and pin limits. Report unknown or unsupported states when a circuit cannot be solved reliably.
3. **Time-dependent signals.** Preserve PWM edges for devices that read timing. Average LED current over a short display window for brightness. Sample the potentiometer voltage when firmware requests an ADC conversion.
4. **Later extensions.** Add capacitors and transient analysis, then validate selected I²C, SPI, and UART devices individually. Publish a per-board compatibility table. Leave RF behavior, thermal damage, arbitrary analog circuits, and full ESP32 Wi-Fi, Bluetooth, and RTOS behavior outside the first release.

## 5. From circuits to robots

Build one **two-wheel obstacle-avoidance rover** before offering a general robot designer.

- Add a motor driver, two geared DC motors, a battery, wheels, a chassis, and a forward-facing distance sensor. Expose motor direction, gear ratio, wheel radius, and sensor mounting position.
- Bind each electrical part to its mechanical counterpart by ID. The sketch drives the motor driver through direction and PWM pins. The driver applies motor torque to wheel joints. The physics engine advances the chassis against the floor and obstacles.
- Convert distance queries into timed sensor pulses that the sketch can read. Synchronize fixed physics steps with the circuit clock and schedule pulse edges at finer resolution. Show wheel speed, distance, and pin traces beside the running code.
- **Acceptance test** — Drive toward a wall, stop at a programmed threshold, then turn. Moving the wall or changing the threshold must change the trajectory. Disconnecting a motor must change the result without editing the sketch.

## 6. Delivery order

| Stage | Work | Exit condition |
| --- | --- | --- |
| 0. Prove the runtimes | Build a headless Uno harness and an early ESP32 compatibility experiment. Test pin read/write, serial, pause, and cancellation. | Save reproducible traces and document which APIs work on each board. |
| 1. Complete one circuit | Build the top-view editor, Uno, breadboard, wires, resistor, LED, IDE, compiler, serial output, fault warnings, and probes. | Complete every electrical and timing check in the first working project from a blank bench. |
| 2. Make the Uno workbench usable | Add orbit view, detailed assets, undo, persistence, button, potentiometer, PWM, ADC, serial input, and diagnostics. | Reopen the saved project and pass all Uno release tests without manual file changes. |
| 3. Release both boards | Finish the ESP32 preview, board-specific warnings, example projects, compatibility table, and build isolation. | Both board test suites pass. A 5 V signal wired to a 3.3 V-only input triggers a warning. |
| 4. Close the robotics loop | Build the rover, motor and sensor models, and a small 3D test arena. | Pass the wall, threshold, and disconnected-motor tests. |
| 5. Grow the library | Add servos, displays, sensors, bus protocols, reusable subcircuits, and custom robot assemblies. | Every new part ships with a working example, supported ranges, and regression tests. |

## 7. Quality checks and first tasks

Use a fixed reference laptop and browser for benchmarks. Initial targets are **60 frames per second** while moving the camera, **under 100 ms** from a button press to visible feedback, and **at least 1× simulated speed** for an Uno benchmark with 20 components and 30 wires. Display actual simulation speed when the device falls behind.

- Test breadboard strip boundaries, rail splits, reversed LEDs, resistor networks, floating pins, and voltage conflicts without rendering. Compare representative voltage and timing traces with physical builds before claiming hardware accuracy.
- Run browser tests for wiring, editing, build errors, pause/reset, save/reload, and importing older project versions. Check that invalid imports and cancelled builds preserve unsaved work.
- Keep original or appropriately licensed assets, record their sources, and verify board footprints against the [Uno R3 pinout](https://docs.arduino.cc/static/c57a658e0f7afad334f6f73e82dfd83d/A000066-full-pinout.pdf) and [ESP32-DevKitC guide](https://docs.espressif.com/projects/esp-dev-kits/en/latest/esp32/esp32-devkitc/user_guide.html).

**Start implementation here**

- [ ] Define the project schema and create a fixture for the D9 circuit above.
- [ ] Compile the example using [Arduino CLI](https://arduino.github.io/arduino-cli/dev/commands/arduino-cli_compile/) and capture D9 edges and UART bytes with [AVR8js](https://github.com/wokwi/avr8js).
- [ ] Compute the LED current from the fixture and prove that removing ground extinguishes it while UART continues.
- [ ] Run the ESP32 GPIO18/GPIO19 experiment and record compatibility gaps.
- [ ] Connect the tested simulation to the editable bench and side IDE. Use the same fixture for the first interactive tutorial.
