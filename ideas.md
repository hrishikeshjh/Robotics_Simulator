# Simtronix robotics experiments and next builds

## Try these on the bench today

For a prewired experiment, open the [dual motor lab](README.md#dual-motor-lab). Change the duty cycle of one motor, open the rocker switch, then compare the serial commands with the motor voltages while power is disconnected.

Start with an Uno project. Save a copy of any sketch you want to keep. Add the listed modules, choose **Generate sketch → Use sketch**, then run. Click a module to operate its controls. Each experiment works independently on ESP32 as well.

| Experiment | Add | What to try |
| --- | --- | --- |
| Logic truth table | 74HC86 | Open the chip’s truth table and watch all four outputs follow 0, 1, 1, 0 across the four generated input rows. |
| Temperature divider | NTC 10K 3950 | At 25 °C the probe should read half the board supply. Raise the temperature to 50 °C and compare the inspector resistance to the ADC estimate. |
| Normally closed contact | Emergency stop NC and RGB LED | Trip the switch to light the red channel. Reset it and check that the signal returns to LOW. This is a logic exercise only. |
| Servo tester | Potentiometer and SG90 | Sweep the knob from 0% to 100%. Watch the horn move and compare its position with the commanded angle in Serial Monitor. |
| Motor with an end stop | Potentiometer, DC motor and limit switch | Set the knob to 100%. Trip the lever and watch the command drop from 255 to 0 while the shaft coasts to a stop. Release the lever to resume. |
| Joystick steering | Joystick and SG90 | Drag horizontally to steer, then release to return to center. Change the generated sketch to read the Y axis instead. |
| Line detector | IR line sensor and RGB LED | Lower reflectance below 50%. The sensor goes LOW and the red channel switches on. Use the serial reading to check the transition. |
| Light meter | Photoresistor | Sweep the light level and compare the maximum ADC counts on Uno and ESP32. The control supplies a normalized divider voltage. |
| Momentary indicator | Pushbutton and RGB LED | Hold the button to activate red. Release it and compare the result with the latching lever control in the motor example. |

## What to build next

**First choice — a two-wheel line-following rover.** It gives the current motors and reflectance inputs a common task. A motor command should move the chassis, change what the sensors see and influence the next turn. A repeatable track makes it possible to compare two sketches.

| Order | Addition | First useful test |
| --- | --- | --- |
| 1 | Dual H-bridge module such as a TB6612FNG, battery, switch and common ground | The dual motor lab covers wiring, independent drive and missing supply warnings. Next, compare wheel speeds under unequal loads. |
| 2 | Two driven wheels, caster, axle spacing and a small track with a dark line | Give both wheels equal speed to go straight, reverse one to pivot, and replay the same initial pose after reset. |
| 3 | Two or three downward-facing IR sensors | Sample the track at each sensor position. Record a lap, display the sensor trace next to motor PWM and count departures from the line. Keep manual reflectance for bench tests. |
| 4 | Wheel encoders and adjustable traction | Compare commanded and measured wheel speed, then add drag on one wheel and tune a feedback controller to drive straight. |
| 5 | Wall blocks and scene-based ultrasonic ranging | Mount the existing HC-SR04 on a servo. Sweep a corridor, stop before a wall and turn toward the open side. |

### Other useful bench additions

- **Wire tracing and probes.** Select a wire to light the entire connected net, dim unrelated leads and show voltage over time. A beginner should be able to find a missing ground without moving the circuit.
- **I²C devices.** Start with a shared SDA/SCL bus, an address scanner and a small OLED. Add an IMU once orientation and acceleration can come from the moving robot.
- **Power and protection.** Model supply limits, motor stall current, a transistor switch and a flyback diode. Show why direct GPIO motor drive is unsafe, with a corrected example.

These are proposals. The current bench uses manually controlled environmental inputs, virtual module supplies and a simplified motor driver.

The [Arduino Starter Kit component list](https://store.arduino.cc/products/arduino-starter-kit-classroom-pack) informed the basic controls and motor circuit ideas. The [Pololu Zumo 2040 user’s guide](https://www.pololu.com/docs/0J87/all) shows how a small robot combines line sensing, motor drive, encoders and inertial sensing.
