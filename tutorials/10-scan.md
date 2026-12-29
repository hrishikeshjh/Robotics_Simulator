# 10. Obstacle-scanning robot

Use a servo-mounted ultrasonic sensor to compare two escape routes. Make the rover turn toward open space and test its behavior when the measurements are missing or equally good.

## 1. Inspect the decision before running

Start **Obstacle-scanning robot**. Choose the Top camera. A wall lies ahead and a block sits to one side of the rover. Identify left and right from the rover’s heading, not from the top of your screen.

The program runs its scan once in setup. The loop then waits. To repeat the entire maneuver, stop and start the simulation. Predict the preferred turn before pressing Run.

## 2. Check the mechanical and electrical links

Open **Circuit**. HC-SR04 TRIG and ECHO use D11 and D12 on Uno or IO16 and IO17 on ESP32. The SG90 uses D13 or IO27. The motor bridge uses a separate switched supply. Follow the servo lead and find the corresponding `head.attach` call.

Return to **Rover → Course settings**. Sonar mount should show the scanner SG90. Set Sonar trim to zero and leave manual inputs off. A 90° servo command points forward. Commands of 0° and 180° point toward opposite sides. The orange ray indicates the direction actually sampled.

## 3. Compare the echo times

Run and watch the beam pause on each side. The supplied obstacle arrangement should yield `left_cm:23 right_cm:73` followed by Turning right. The head returns to the center before the wheel command begins. The rover pivots and then drives briefly.

The sketch divides echo width in microseconds by 58. A 23 cm return corresponds to about 1334 µs and a 73 cm return to 4234 µs. Use a logic capture on the ECHO pin to compare the pulses. Avoid changing obstacle positions during the measurement.

## 4. Follow the safety branches

Find `rangeAt`. It commands the servo, allows 650 ms for movement, pulses TRIG high for 10 µs and waits up to 30000 µs for an echo. The simulated full sweep takes about 360 ms. A shorter delay can sample the sensor while the horn is moving.

A zero on either side produces Check sonar wiring. Equal distances or two readings below 55 cm produce No clear side. Otherwise the sketch drives the wheels in opposite directions for 500 ms and then commands both forward for 980 ms. These delays are specific to this rover.

## 5. Reproduce a stuck mount

Stop. Change **Sonar mount** to Fixed and run again. Both commands now sample the same forward wall. Expect approximately 27 cm on both sides, No clear side and zero travel. The servo command can be correct while the mechanical attachment is wrong.

Restore the SG90 mount. For a separate wiring fault, stop and change only the echo constant to an unused input. The echo should time out and the rover should remain stopped. Undo the edit before the final test.

## 6. Reverse the problem

Choose **Place obstacle** and clear the existing blocks. Add a block on the opposite side at roughly the same distance from the starter position. Align it with the side-facing beam. The range can differ by a few centimetres because placement is manual.

Run again and check for Turning left. Finally place obstacles on both sides within 55 cm. Verify that the rover rejects both routes. Save each scene separately. A single horizontal ray cannot see every hazard in the swept area, and this example makes one decision per run. It is a starting point for repeated sensing and closed-loop navigation.
