# 09. PID line-following rover

Tune a two-wheel rover to finish a course without leaving the line. Compare two controlled runs, then separate steering errors from effects caused by traction or wheel drag.

## 1. Establish a fair comparison

Choose **PID line-following rover** from the project tutorials. Its template loads the timed track with the center wall removed. Keep the starting pose, wheel radius, traction and sensor settings unchanged for the first two runs. Use the Arena or Top camera to see the whole route.

Define success as reaching the green finish with zero collisions and zero line departures. A faster run that cuts across the track fails that test. Use simulated finish time instead of a stopwatch.

## 2. Trace the feedback path

Open **Circuit**. U3 drives U4 and U5. The left and right line sensors use A0 and A1 on Uno or IO32 and IO33 on ESP32. The encoder outputs U6 and U7 use D2 and D3 or IO34 and IO35. The forward sonar uses D11 and D12 or IO16 and IO17.

Return with **Rover**. The two reflectance sensors sit ahead of the axle. The program calculates `right − left`. The result is positive when only the right sensor sees the line and negative when only the left sensor sees it. Both sensors on and both sensors off produce the same error of zero. Watch the individual indicators.

## 3. Record the reference run

Press **Run simulation**. Watch Line L / R, wheel RPM and Hits / exits. Stop after a clean finish. With the supplied geometry and gains, a reference run takes about 3.86 simulated seconds. Record the actual time before stopping because Stop resets the display.

Repeat with **Serial plotter → Wheel RPM**. During each bend one wheel should speed up and the other should slow. Pause and select Position to inspect the path. Download CSV while the run is still available if you want to compare traces.

## 4. Tune one term at a time

Find `kp = 65, ki = 4, kd = 0.22`. Proportional gain reacts to the present error, integral gain accumulates bias and derivative gain reacts to the rate of change. The sketch limits both the accumulated error and the steering correction.

Change only kp to 60. Restart from the same pose and record finish time, hits and exits. A reference run takes about 3.87 seconds. A difference of a hundredth of a second is too small to justify a general recommendation. Compare steering stability over several runs.

## 5. Introduce a disturbance

Save your baseline. In **Course settings** raise Left wheel drag to 40%. Run again and compare the two RPM traces and encoder counts. If the rover drifts, inspect which wheel is slower before editing the sign of the controller.

Restore drag to zero. Turn on manual sensor inputs and observe how the feedback changes when the scene no longer controls reflectance. Turn manual inputs off before recording another scored run.

## 6. Separate slip from tuning

With the rover stopped choose **Design chassis → Wheel drive**. Increase total mass and reduce friction. Use **Odometer vs travel** in the plotter. Wheel rotation can indicate more distance than the chassis covers. This difference is especially visible during acceleration.

Repeat with the stock chassis. Save the values of kp, ki, kd, track width, mass and friction alongside each trace. Report which run was fastest among clean finishes and which setting improved repeatability. The traction model is an estimate awaiting physical calibration.
