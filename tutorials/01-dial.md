# 01. Dial-controlled beacon

Use a rotary dial to set how quickly an LED flashes. Learn the difference between a voltage, an ADC count, a half-cycle and a complete blink.

## 1. Open the project

Choose **Project menu → Project tutorials → Dial-controlled beacon** and start the project. The tutorial saves a snapshot before loading the circuit. Use the **Arduino Nano** on the bench as U1. The other board is the workspace host. Check that the IDE names the Nano as the active controller.

Find the Grove rotary angle sensor U2 and the red LED. Leave the dial at 50% for your first run. Write down a prediction for what increasing the dial will do. Faster and slower are both plausible interface choices.

## 2. Trace the circuit

U2 AO goes to U1 A0. U1 D13 connects to breadboard f13. The LED runs from h13 to i12. The 330 Ω resistor runs from h12 to h4. U1 GND returns through f4. Trace each numbered strip separately. Holes f through j with the same number share a conductor.

The sensor uses implicit power in this simulation. When D13 is high, the LED and series resistor form a current path. A first estimate for the current is `(5 − 2) / 330`, about 9 mA. The simulator also includes LED series resistance, so expect a slightly smaller reading.

## 3. Measure a baseline

Press **Run simulation**. Check Serial Monitor for `adc:512 interval_ms:465`. Open **Add parts → On bench**, search for Rotary Angle and select U2. Change **Signal level** to 0%, 50% and 100%. Wait two full blinks after each change.

At those settings expect 0, 512 and 1023 counts. The corresponding intervals are 80, 465 and 850 milliseconds. One complete blink lasts 160, 930 or 1700 milliseconds because the sketch waits once while high and once while low.

## 4. Change the response

Stop the simulation. Find `map(raw, 0, 1023, 80, 850)` in the editor. Exchange the last two numbers. Run again at 100%. The LED should now blink quickly even though the ADC reading is still near 1023.

For a warning beacon with a brief flash, keep the low interval adjustable and change only the delay after `digitalWrite(ledPin, HIGH)` to `delay(40)`. At maximum low interval the light is now on for roughly 4.5% of each cycle.

## 5. Diagnose a dark LED

Stop. Move the jumper from f13 to f14, leaving the LED at h13. Run and inspect the serial values. They still change because the dial and CPU remain connected. Probe f14 and h13 during the slow blink. Only f14 follows the output.

Stop and undo the circuit change. Check that the LED works again. This separates a physical routing fault from a timing error.

## 6. Port the design

Open **Projects & history → Examples** and search for ADC blink. Try the Mega, Pico and NodeMCU versions. The external LED uses D13, GP15 or IO4 respectively. Each example sets its own pin constants.

Compare midpoint ADC counts and actual dial voltages. These previews normalize to ten bits, so 50% gives about 512 counts on either a 5 V or a 3.3 V scale. Save a snapshot with the board name, full-scale voltage and measured blink period.
