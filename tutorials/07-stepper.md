# 07. Precision indexing table

Turn a virtual indexing table exactly a quarter revolution, hold it, and return home. Use the A4988 and NEMA 17 project to distinguish motor commands from actual simulated shaft movement.

## 1. Define the motion

Launch **Precision indexing table** from the project tutorials. The simulated motor has 200 full steps per revolution. Each full step is 360 / 200, or 1.8°. A 90° index therefore requires 50 rising STEP edges.

Locate U1, the 12 V supply, U2, the driver carrier, and U3, the bipolar stepper. These are logical simulation terminals. The model simplifies the carrier and does not set winding current or model thermal limits.

## 2. Verify power and coils

Trace U1 positive to U2 VMOT. U1 negative, controller GND1 and U2 GND meet at c9, a9 and e9. VIO connects to 5V on the Uno and 3V3 on the ESP32. A powered motor supply alone is insufficient.

Match U2 A1, A2, B1 and B2 to U3 A+, A−, B+ and B− in order. STEP, DIR and EN connect to D3, D4 and D5 on Uno or IO18, IO19 and IO23 on ESP32. EN is active low. Leave MS1 and MS2 open for the full-step experiment.

## 3. Measure angle and time

Run the sketch. Open **Add parts → On bench**, select A4988 and follow the angle indicator. After 50 accepted pulses the indicator should reach 90°. Serial Monitor prints Quarter turn. The sketch holds for half a second before commanding the opposite direction. At Home the net angle should return to zero.

Each pulse has a 10 microsecond high interval followed by roughly 15 milliseconds low. Fifty cycles take about 750.5 ms. The total out-and-back cycle includes two 500 ms holds and lasts about 2.5 seconds.

## 4. Program a different station count

Stop and replace the loop condition `i < 50` with `i < 25`. Update the printed label to Eighth turn so the message describes the new motion. Restart. Expect 45° rather than 90° and approximately half the movement time.

Restore 50 pulses. Connect MS1 to a high logic rail while leaving MS2 low. This model now advances half a full step per pulse. Predict the angle, then double the pulse count to recover a quarter revolution. Return to the full-step configuration before the next test.

## 5. Diagnose an open winding

Save a snapshot. Stop and remove the jumper from U2 A1 to U3 A+. Run the original program. Serial Monitor can still announce Quarter turn because the sketch counts commands. Inspect U2 and confirm that its shaft stays home and the coil check reports a missing connection.

Stop, undo the circuit change and repeat. If the indicator still stays at zero, check EN, VMOT, VIO, the return path and the order of both coils before changing the delay.

## 6. Build an indexing sequence

Replace alternating direction with four consecutive clockwise groups of 50 pulses. Keep the half-second hold between groups. Log the station number after each group. You should reach 90°, 180°, 270° and one full revolution.

Add a reverse sequence and check that the net count returns to zero. The simulator tracks accepted commands. It cannot tell whether a physical motor would miss steps under a heavy load. A real positioning system also needs a homing reference.
