# 05. Greenhouse humidity alarm

Build an environmental monitor with a temperature and humidity sensor, a two-line status display and an alarm threshold. Verify both the measurement timing and the integrity of the received data.

## 1. Define an alarm policy

Open **Project menu → Project tutorials → Greenhouse humidity alarm**. The supplied sketch updates the display about three times a second. It rounds relative humidity to the nearest whole percentage and raises an alarm at 70% or higher.

Write down what the display should say at 69%, 70% and 71%. The expected sequence is Normal, HIGH HUMIDITY and HIGH HUMIDITY. The alarm is a demonstration threshold you can change.

## 2. Check the sensor and display

U1 is an SHT40 at `0x44`. U2 is an LCD at `0x27`. Both share 3V3 on strip 3, ground on strip 7, SDA on strip 11 and SCL on strip 15. On Uno use A4 for SDA and A5 for SCL. On ESP32 use IO21 and IO22.

Find the SHT40 under **Add parts → On bench**. Its temperature slider sets degrees Celsius. Its humidity slider sets relative humidity independently. Leave manual pin drives disabled so the automatic bus model can answer requests.

## 3. Run the boundary test

Press **Run simulation**. The initial serial readings should be close to `temp_C:24.00 rh:55.00`. Inspect the LCD. It should show Humidity 55% on the first line and Normal on the second.

Set temperature to 31 °C without touching humidity. Confirm only the temperature field changes. Now sweep humidity through 69%, 70% and 71%. Return to 40%. Check that the longer alarm message is completely erased. The extra spaces in the shorter LCD string matter.

## 4. Inspect the six-byte frame

Open **I²C log**. Find a write of `FD` to 0x44 followed by a six-byte read. The sketch waits 12 ms between the command and the request. A high-precision conversion in this model needs 8.3 ms.

The first two bytes are the temperature word, followed by a checksum. The last three carry humidity in the same arrangement. The sketch checks each word separately. Temperature is `−45 + 175 × raw / 65535`. Relative humidity is `−6 + 125 × raw / 65535`. The conversion is specific to the SHT40. A sensor that shares its address may use a different command or scale.

## 5. Diagnose stale or missing data

Stop and change `delay(12)` to `delay(1)`. Run again. Expect Check sensor or timing because the request arrives before a sample is ready. Check that the address is correct and compare the bus timestamps.

Restore the delay. To test the other failure path, insert `d[0] ^= 1` immediately after the six bytes are read, ending the statement with a semicolon. The checksum should now reject the frame. Remove that line and confirm a fresh valid measurement.

## 6. Prevent alarm chatter

Replace the single threshold with a persistent Boolean alarm. Set it when humidity reaches 70% and clear it only below 65%. Use that Boolean to choose the LCD message. Keep the variable outside the loop so it survives until the next frame.

Try 64, 68, 71, 68 and 64%. The expected states are off, off, on, on and off. Save the working version. This simulation tests the protocol and decision logic. It does not model air circulation, condensation or the sensor’s physical response time.
