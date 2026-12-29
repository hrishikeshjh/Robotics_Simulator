# 04. Automatic light meter

Read a BH1750 over I²C, display the result on a 16×2 LCD and use a bus capture to locate a missing jumper. Both modules share the same two signal wires.

## 1. Identify the clients

Start **Automatic light meter** from **Project menu → Project tutorials**. Find U1, the BH1750 light sensor, and U2, the LCD. Each has VCC, GND, SDA and SCL. Leave the default address and pin labels in place.

Write down the addresses `0x23` for the sensor and `0x27` for the display. Both are seven-bit addresses. The controller adds the read or write bit during transmission. Entering the already shifted address in the sketch will select the wrong device.

## 2. Reconstruct the bus

Trace the short breadboard strips. Strip 3 carries 3.3 V, strip 7 is ground, strip 11 is SDA and strip 15 is SCL. The board uses column a, the sensor uses c and the display uses e. The center gap keeps the opposite side electrically separate.

On Uno the board ends of the two signals are A4 and A5. On ESP32 they are IO21 and IO22. Compare the order of the two signals at each module. Accidentally joining SDA to SCL produces a different fault from leaving one module disconnected.

## 3. Compare three views

Start the simulation. Open **Add parts → On bench**, select U1 and change **Light · lx** from 720 to 120. Watch Serial Monitor settle near `lux:120`. Inspect U2. The first line should say Ambient light and the second should show the new value.

Switch to **I²C log**. Identify the two-byte read from 0x23 and the writes to 0x27. Return to Serial Monitor and try 1200 lx. The number of characters changes, so the sketch pads the reading with spaces to erase old digits.

## 4. Decode a sensor reading

The setup writes `0x10` to select a continuous measurement mode. The loop asks for two bytes. The first is the high byte. Reconstruct the integer as `256 × high + low` and divide it by 1.2.

At 720 lx the raw value is 864, or `0x0360`. At 120 lx it is 144, or `0x0090`. Use **Trace and probe → Logic**, choose the SDA and SCL channels and select I²C decoding. Pause after a read and compare the bytes with the arithmetic.

## 5. Break just one branch

Stop and disconnect U1 SDA from c11. Keep U2 SDA intact. Run again and check the error message and bus log. A NACK at 0x23 means the sensor failed to acknowledge. An old number on a display cannot prove that the next measurement succeeded.

Open **Project menu → Check circuit**. Review the proposed SDA connection. Apply the correction, rerun and verify that changing the light setting changes the LCD again.

## 6. Add a night indicator

In the success branch, after the lux calculation, print a labeled state using `Serial.println(lux < 150 ? "night:1" : "night:0")`. Test 149, 150 and 151 lx. Record the exact transition and consider rounding of the integer lux value.

For a steadier indicator, keep the previous state between readings. Enter night below 130 lx and leave it above 170 lx. Sweep the slider slowly through the middle band in both directions. Inside that band the answer should depend on the previous state.
