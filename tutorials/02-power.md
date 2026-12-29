# 02. Regulated power monitor

Build a supply monitor that follows two regulator stages and reconstructs the final rail from a divided ADC reading. Learn why a low measurement can have several different causes.

## 1. Choose a target

Start **Regulated power monitor** from **Project menu → Project tutorials**. The bench contains a 9 V battery U1, a 7805 stage U2, an AMS1117 module U3 and two 10 kΩ resistors. Use either the Uno or ESP32 workspace. Leave the board unchanged while collecting the first set of readings.

Your goal is to distinguish a missing supply from an incorrect scale factor using only the probe and the running sketch.

## 2. Follow the power path

Trace U1 positive to U2 IN and U2 OUT to U3 IN. The return connections meet on a3 through e3. A reading relative to controller ground is useful only when that common return exists.

U3 OUT goes to e14. The upper resistor connects c14 to c9. The lower resistor connects e9 to e3. The ADC jumper runs from a9 to A0 on Uno or IO34 on ESP32. Check that strip 9 is shared by both resistors and the ADC wire. It must remain separate from strips 3 and 14.

## 3. Record four voltages

Run the project. Use **Trace and probe** to inspect the battery, U2 OUT, U3 OUT and strip 9. Expect approximately 9.00 V, 5.00 V, 3.30 V and 1.65 V. Use **Add parts → On bench** and search for AMS1117 to inspect the final stage directly.

Serial Monitor should show `output_V:3.30` about four times a second. If it shows 1.65 V, compare the sketch with the divider equation before moving any wires.

## 4. Recover the original voltage

A divider produces `Vtap = Vout × Rbottom / (Rtop + Rbottom)`. Equal resistances halve the rail. The sketch first calculates volts from ADC counts, then doubles the result.

Add `Serial.println(raw);` just after the analog read. A 1.65 V tap should produce about 338 counts on a 5 V, ten-bit Uno and about 2048 counts on the 3.3 V, twelve-bit ESP32 model. Rounding explains a difference of one count. Delete the extra print before using the plotter to compare voltage changes.

## 5. Trigger an input fault

While running, select the 9V Battery and lower **Supply voltage** to 7 V. Inspect U2 first. The model releases its output outside its supported window. With no upstream drive, the lower divider resistor holds the tap near ground. Observe the difference between a floating regulator output and a measured zero at the tap.

Restore 9 V. The output should return to 3.30 V. Stop and temporarily disconnect U3 ground. Compare the warning with the undervoltage case, then undo the wire change.

## 6. Design a new divider

With the simulation stopped, change the upper resistor (c14 to c9) to **20000 Ω** while keeping the bottom at 10 kΩ. Predict 1.10 V at the tap. Update the reconstruction multiplier from `2.0` to `3.0` and verify both readings.

Save the circuit and your measured values. This experiment tests fixed output levels and return paths. It omits regulator temperature, current limits, capacitor stability and continuous dropout curves. Use a physical reference circuit before relying on these results for a hardware design.
