# 06. Animated LED matrix

Make an eight-by-eight display draw a moving diagonal. Decode the clocked data, change a single bit pattern and diagnose a display that receives bytes but stays blank.

## 1. Establish the display orientation

Choose **Project menu → Project tutorials → Animated LED matrix**. U1 is the MAX7219 matrix. Before running, sketch an eight-by-eight grid on paper. Mark one square in each row, shifting the selected column by one as you move down.

The project sends one byte per row. Each bit is one pixel. There is no text renderer involved, so you can predict a complete frame from eight integers.

## 2. Verify the five leads

U1 uses 5V and GND1 on both workspaces. DIN connects to Uno D11 or ESP32 IO23. CS goes to D10 or IO5. CLK uses D13 or IO18. These pin assignments are for the built-in simulation.

The controller sends the row address first and the data second. It holds CS low while sending both bytes and raises CS to latch them. If you observe a clock but CS never rises, the displayed frame will not update.

## 3. Watch the first complete sweep

Run the project and select the MAX7219 from **Add parts → On bench**. Look at its pixel preview. Expect a diagonal that wraps at the edge. There should be eight lit pixels with one in each row. The program pauses for 180 ms between frames.

Observe the image for two seconds. Eight animation steps take roughly 1.44 seconds plus the bus transfers. If the display is blank, check the initialization sequence before changing the animation loop.

## 4. Read the command bytes

The setup writes `0x0C` with 1 to enable normal operation. It writes `0x0B` with 7 to scan all eight rows and `0x09` with 0 for raw bits. The loop uses addresses 1 through 8 even though the row variable begins at zero.

In the first frame the data bytes are `01 02 04 08 10 20 40 80` in hexadecimal. The expression `1 << ((row + col) % 8)` moves one set bit and wraps after column seven. Changing the delay changes speed without changing those bytes.

## 5. Isolate a configuration fault

Stop and change `sendRow(0x0C, 1)` to `sendRow(0x0C, 0)`. Restart. The sketch still sends row data, but the device is in shutdown. Restore the 1 and rerun.

Next replace the data expression in the inner loop with `0x81`. You should see the two outside columns lit. If that static pattern works, the supply and latch path are functioning and any remaining question concerns animation math.

## 6. Draw a custom sprite

Declare `const byte face[8] = {60,66,165,129,165,153,66,60}` above setup and terminate the declaration. Replace the row data expression with `face[row]`. Keep the row address as `row + 1`. The result should be a symmetric face.

For a scrolling sprite, use `face[(row + col) % 8]`. Save a snapshot of the static version first. Compare the direction of the animation with your paper grid and reverse the row order to flip it vertically. The preview represents pixel states, not optical brightness or peak LED current.
