# Flux

A local WebGPU electronics workbench for Arduino Uno R3 and ESP32 DevKitC V4. Each board has a separate autosaved circuit and sketch.

## Run

Use Node 24 and run `npm ci` once, then `npm run webgpu` on this Linux laptop. It starts or reuses the local app at http://127.0.0.1:5173/ and opens a separate Chrome app window. Keep the server running while working. The launcher enables Vulkan for this Chrome process and prefers Intel on this dual-GPU laptop to avoid a cross-adapter texture allocation failure. Set `CHROME_BIN` or `VK_DRIVER_FILES` to override the executable or Vulkan driver. It doesn't modify your normal Chrome profile.

For other systems, use `npm run dev` and open the printed localhost URL. The footer identifies the actual renderer. The app requests WebGPU first and uses WebGL 2 if necessary. Loading includes the fonts, starter firmware, AVR worker, materials, shaders, and initial frame. No remote graphics assets are required.

## Try it

1. Press **Run simulation**. A2 acts as a digital output. The sketch toggles it every second, and the serial monitor prints each change. Pause, resume or stop with the header controls.
2. Change both delays to 200 and run again. Verify checks the sketch without starting it. The editor compiles one sketch at a time.
3. Click the resistor to change its value or click the LED to reverse it. The inspector shows current while running. Changing electrical connections stops the run.
4. Drag the background to orbit, Shift-drag to pan, scroll to zoom, and drag boards to move them. Use the cube for a top view. Pick a tool and click two free sockets. For an LED select the anode first. Press Escape to cancel.
5. Use the project menu to rename, export, restore Blink or clear the breadboard. The current project autosaves to this browser profile and origin. Export before switching browsers or replacing a project.

## Wiring shortcuts

- In **Select**, drag between two free sockets. The preview snaps to nearby holes and shows the five connected breadboard contacts. Green means the target is available. Red means the connection cannot be made.
- Pull either end of a jumper to move it. For a module, pull the controller plug to an available compatible GPIO. A rejected drop preserves the old connection. Changing a pin leaves your code intact, so update the pin in the sketch or generate a new example.
- Pull the middle of any cable to bend it while running. Click a jumper for exact **From** and **To** menus or to reset its bend. Module inspectors can reset all their wire bends.
- For repeated connections, choose **Connect wire**, select a color and click two sockets per jumper. Escape exits the tool. Right-click cancels a pending connection. Undo or redo a completed edit with Ctrl+Z or Ctrl+Shift+Z.

See [robotics experiments and next builds](ideas.md) for six projects and the proposed line-following rover.

## ESP32 and interactive modules

Switch boards using the chip menu in the header. The first ESP32 project includes an HC-SR04, an SG90 servo and a DHT22. Run it immediately without installing any third-party board libraries. Select the ultrasonic sensor and move the distance slider. The sketch uses the distance in centimeters as an angle in degrees, clamped to 180°. A red LED turns on below 80 cm. The DHT22 reports temperature and humidity in the same loop, which waits 2.1 seconds between samples.

- **Add parts** searches 26 parts including the original breadboard components. Each new module claims free signal pins. Drag modules to rearrange them. Click a module to change pin assignments, remove it, or adjust its simulated inputs during a run.
- **Generate sketch** previews a new Arduino C++ example for the current module and pin assignments. It replaces the editor contents only after you select **Use sketch**. Save important edits before replacing the sketch. The generator covers modules and the starter LED circuit, not arbitrary breadboard networks.
- **Libraries** in the IDE shows required and optional packages, versions, include lines, dependency names and installation status. The list reflects both attached hardware and recognized includes. DHT sensors need the Adafruit DHT sensor library and Adafruit Unified Sensor. SG90 uses Servo on Uno and ESP32Servo on ESP32. The stepper uses Stepper. The default ultrasonic, analog and DC motor examples use board core APIs. NewPing and MQUnifiedsensor are optional. MQTT, radios and other wireless APIs are outside the runtime model.
- The **Install** actions use the local Arduino CLI and its package index, with pinned versions and explicit dependencies. The project keeps packages in `.flux/libraries`, shared between its two board workspaces. A network connection is needed for packages missing from the Arduino download cache. The compiler can read those packages, but it cannot download more while compiling.
- **Verify sketch** uses the selected native board toolchain. For ESP32, Flux checks that the IDE produces an actual binary for `esp32:esp32:esp32`. This can take a minute or more. The compiled ESP32 binary is not flashed or executed.

## Simulation boundaries

| Part | Model |
| --- | --- |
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

Module signal leads connect directly to the controller. Reassign them by dragging the board plug or using the inspector. Power, common ground, motor drivers and required 3.3 V level conversion are implicit. Real hardware needs those circuits. The scene is not a complete physical wiring guide. Only the breadboard LED, resistor and jumper network participates in the DC solver. Do not use this model to determine safe electrical limits or gas exposure.

The Uno without modules runs compiled ATmega328P firmware via AVR8js. The bundled Blink firmware works without a compiler. The DC model samples GPIO output states every 20 simulated milliseconds and may miss rapid PWM edges. Floating nets and conflicting outputs are unreliable.

ESP32 projects and Uno projects with modules run in **API simulation**. A sandboxed Zig C++ compiler targets WebAssembly. A worker implements GPIO, timing, serial, analog, pulse and selected library APIs. It requires WebAssembly JSPI support in the browser. This is a C++ subset with no Arduino prototype generation, hardware registers, native ESP32 instruction execution, Wi-Fi, Bluetooth or FreeRTOS scheduling. Unmodeled libraries such as MQUnifiedsensor are available for native verification only. Use **Stop** to terminate a non-yielding sketch.

The local compiler and installer are for trusted use on this Linux x86-64 workstation. Run the loopback Vite server with Bash, Bubblewrap, unprivileged user namespaces and Arduino CLI with the required board cores installed at the standard paths. A static deployment alone cannot compile sketches or install packages.

## Checks

Use `npm test`, `npm run build`, then `npm run preview`. Regenerate the packaged example after editing the sketch with `bash compile.sh < src/blink.ino > src/blink.hex`. See [plan.md](plan.md) for the broader roadmap.
