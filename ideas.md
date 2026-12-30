# Simtronix robotics experiments and next builds

## Rover measurement run

Open **Projects & history → Examples → Rover measurement run** on Uno or ESP32. This virtual fixture drives into a wall to load the motors. Keep this sketch in the simulator.

1. Inspect **Course settings → Design chassis**. The four-wheel skid chassis has a 10 cm wheelbase and a sonar arm attached to the scanner. Start with 85% grip and the supplied battery model.
2. Run the sketch. At 500 ms the scanner centers and both PWM commands rise to 128. At 1,200 ms both reach 255. At 2,400 ms the drive switches off. Pause at the 3,200 ms serial prompt.
3. In **Serial plotter**, compare slip, contact force and pack voltage. Select **Pack voltage (V)** and click the dip around 1,200 ms. Change to **Motor current (A)**, then **Contact (N)** to inspect the same instant. Use the arrow keys to find the first contact and the voltage recovery after cutoff. Download the trace before restarting.
4. Lower grip and repeat. Compare the onset of slip and peak force at the same elapsed time. Restore grip, then change only the pack resistance to isolate its effect.
5. Use [Compare](README.md#chassis-and-measurement) with independent measurements. Record the wheel dimensions, gearing, mass, surface, battery settings, units and time origin with each run. A second simulation is useful for sensitivity testing but cannot establish hardware accuracy.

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

## Rover and instrument challenges

For full builds, follow the [ten project tutorials](tutorials/README.md) from the IDE. Try the greenhouse alarm at three readings around its threshold, or move the scanner obstacle and predict the next turn.

Open **Project menu → Guided lessons** for eight exercises with live checks. For independent experiments, save a snapshot and open a local copy under **Projects & history → Examples**.

| Experiment | Change | Evidence to collect |
| --- | --- | --- |
| Line following | Load the timed course, run once, then change one of the steering gains. | Compare finish time, exits and the serial error trace at the same start pose. |
| Uneven load | Set left wheel drag to 40%. | Compare Wheel RPM with the encoder counts. Estimate how often the polling sketch misses pulses. |
| Coasting downhill | Add a 4 cm ramp and switch off motor power near the crest. | Compare the position plot with a flat run. |
| Sonar | Move the wall closer, then turn the sensor 45°. | Compare the orange bearing, distance reading and first turn. |
| Wiring repair | In the Uno rover sketch, change irL from 14 to 16. Open Check circuit. | Verify the proposed left lead, apply, run, undo and compare. |
| Bus fault | Open the light meter, disconnect SDA and run again. | Compare the serial error, I²C log and decoded A4/A5 capture. |
| Stepper fault | Open the stepper lab and remove a coil lead. | Check the driver message and shaft angle. Reconnect and compare. |
| Battery sag | Enable sag, set the pack to 65% and switch off motor power while driving. | Compare running and idle voltage at the same resistance. |
| Scanning sonar | Run the scanning example, then switch the mount to Fixed and rerun. | Compare left and right distances and the resulting turn. |
| Regulator chain | Drop the 9 V battery to 7 V and restore it. | Probe each stage and compare with the reconstructed ADC voltage. |

## What to build next

- Derive IMU acceleration from the moving chassis and compare it with wheel odometry.
- Model supply limits, motor stall current and a flyback circuit. Validate against measured waveforms.
- Compare measurements across completed attempts, including steering gains and finish times.

The [Arduino Starter Kit component list](https://store.arduino.cc/products/arduino-starter-kit-classroom-pack) informed the basic controls and motor circuit ideas. The [Pololu Zumo 2040 user’s guide](https://www.pololu.com/docs/0J87/all) shows how a small robot combines line sensing, motor drive, encoders and inertial sensing.
