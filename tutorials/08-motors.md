# 08. Independent wheel drive

Control two geared DC motors with one TB6612FNG, change the direction of just one motor and investigate why a running program can coexist with two stationary wheels.

## 1. Identify the two power domains

Start **Independent wheel drive**. U1 is a four-cell AA pack with an ideal 6 V supply. U2 is its rocker switch. U3 is the dual bridge. U4 and U5 represent the left and right motors. The sketch runs on the selected controller.

Follow the red wire from U1 positive through U2 to U3 VM. A separate connection runs from the controller logic rail to U3 VCC. The battery negative, bridge ground and controller return meet on strip 13. The rocker should interrupt only motor power.

## 2. Map the control wires

For Uno, channel A uses D5 for PWMA and D7 and D8 for AIN1 and AIN2. Channel B uses D6, D9 and D10. STBY goes to D4. On ESP32 the equivalent groups are IO25, IO18, IO19 and IO26, IO21, IO22. STBY goes to IO23.

U3 A01 and A02 feed U4. B01 and B02 feed U5. Follow both wires in each pair. A motor responds to the difference between its two terminals. Measuring only one lead against ground can obscure a reversal.

## 3. Predict the average drive

Start the simulation. Select U4 and then U5 under **Add parts → On bench**. The initial PWM commands are 170 and 85 out of 255. Multiplying by the 6 V supply predicts approximately 4 V across A and 2 V across B.

Every two seconds B changes sign. The monitor prints its commanded direction every half-second. Watch long enough to observe at least two reversals. The A output should keep its original polarity and duty throughout.

## 4. Make the motors match

Stop. Change `analogWrite(pwmB, 85)` to `analogWrite(pwmB, 170)`. Rerun. The two magnitudes should now agree. During reverse, the signed terminal differences will still disagree. This is the basic control pattern for pivoting a differential-drive robot.

Next set both direction inputs on one channel high. Compare its terminal difference with the forward case. Equal terminal voltages produce zero differential drive even when the PWM command is nonzero. Restore the original direction logic.

## 5. Diagnose a loss of power

While the program runs, select the rocker switch and open it. The commands should continue to alternate. Inspect U3 VM and the motor terminals. A disconnected supply is electrically different from a logic command of zero.

Close the switch. The motors should follow the current direction command without restarting the sketch. For a second test, stop and temporarily disconnect STBY. Compare the resulting drive state with the supply interruption. Reconnect it before continuing.

## 6. Move from voltage to motion

Save a snapshot, then open the two-wheel rover. In **Course settings** enable **Model battery sag** with the rover stopped. Run, observe the loaded voltage and turn motor power off. Compare the recovered voltage with the loaded reading.

Record the PWM values and supply voltage alongside the wheel speeds. The bench example uses averaged terminal voltage. The rover adds motion, load and pack estimates. Those estimates do not establish the current rating, efficiency or safe stall duration of a physical driver.
