# Ten projects to build in Simtronix

Start in either the Uno or ESP32 workspace. Open **Project menu → Project tutorials**, select a title and read the project before choosing **Start project**. Each starter includes the wiring and a complete sketch. The first project runs on a placed Nano in either workspace. The others adapt the pin assignments to the selected board.

Start with the beacon if you are learning electronics. For a first robotics build, try the wheel drive, then the line follower and the scanner. Each guide has six steps. The final step asks you to change the design and check the result.

| Project | Experiment | Evidence to save | Starter source |
| --- | --- | --- | --- |
| [01 · Dial-controlled beacon](01-dial.md) | Map a dial voltage to a blink interval. | Record ADC counts and full periods at three dial positions. | [Nano](../src/controllerLab.ts) |
| [02 · Regulated power monitor](02-power.md) | Trace a battery through two regulators and a divider. | Measure four voltages before and after an input fault. | [Power](../src/regulatorLab.ts) |
| [03 · Self-testing binary adder](03-adder.md) | Test a logic package with every three-bit input. | Identify the two rows that survive swapped outputs. | [Adder](../src/adderLab.ts) |
| [04 · Automatic light meter](04-light.md) | Read a digital lux sensor and write to a shared LCD. | Capture a successful I²C exchange and a missing acknowledgement. | [Light](../src/lightLab.ts) |
| [05 · Greenhouse humidity alarm](05-climate.md) | Decode a six-byte sample, check its integrity and set an alarm. | Test just below, at and above the threshold. | [Climate](../src/climateLab.ts) |
| [06 · Animated LED matrix](06-matrix.md) | Turn row addresses and bit masks into an animation. | Draw a sprite and explain which bit lights each pixel. | [Matrix](../src/matrixLab.ts) |
| [07 · Precision indexing table](07-stepper.md) | Convert pulses into angles and find a missing coil connection. | Compare pulse counts with commanded angle in two modes. | [Stepper](../src/driverLab.ts) |
| [08 · Independent wheel drive](08-motors.md) | Control two motors, reverse one and interrupt their supply. | Compare PWM and motor voltage during cutoff. | [Bridge](../src/motorLab.ts) |
| [09 · PID line-following rover](09-pid.md) | Tune steering on a repeatable course. | Compare departures, collisions and finish times for two gain sets. | [Rover](../src/rover.ts) |
| [10 · Obstacle-scanning robot](10-scan.md) | Aim a sonar head and turn toward an open route. | Record both ranges and the chosen turn before and after moving a block. | [Scanner](../src/scanLab.ts) |

## Working through a project

1. **Predict before running.** Write down the expected voltage, timing, output or motion with its unit. Start the supplied sketch unchanged to establish a baseline.
2. **Inspect a connection.** Choose **Add parts → On bench**, search by part name and select a result. Select a terminal to trace its net. Check the return path as well as the signal. Some simulated modules use implicit power.
3. **Change one variable.** Live sensor sliders can move during a run. Stop before rewiring or editing the program. To undo a circuit edit use **Undo circuit change**. To undo code, click the editor and press Ctrl+Z or Cmd+Z.
4. **Compare the result.** Record the board, sketch change, predicted value, observed value and possible cause of any gap. Repeat with the original setting. A successful serial print alone cannot confirm a motor moved.
5. **Keep your work.** The tutorial heading collapses to leave room for the editor. The book opens the full guide. Your step is saved with this board on this browser. **End tutorial** removes the instructions and keeps the circuit. To recover the previous project, open **Projects & history → Device** and look for **Before tutorial**. Export the project to carry your circuit and code elsewhere.

These are simulator experiments. The [simulation boundaries](../README.md#simulation-boundaries) explain which effects the models omit. Treat terminal names as schematic labels and verify the actual board, voltage levels and protective components separately before building hardware.
