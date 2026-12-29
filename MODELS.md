# Simtronix model guide

Open **Projects & history → Examples**. Search for a board or device, choose **Open local copy**, then run. Use **Add parts → On bench** to inspect the connected part and adjust its input. The examples use the active Uno or ESP32 workspace.

## Placed controllers

In an **ADC blink** example the placed board runs the sketch and the main board stays idle. The table shows the pins wired by each example. The LED is external. All nine previews normalize the dial to 0–1023, so 50% gives about 512 and a 465 ms blink interval. Hardware ADC resolution and pin capabilities can differ.

| Preview | Logic | Dial input | LED | Native compile check with installed core |
| --- | --- | --- | --- | --- |
| Arduino UNO | 5 V | A0 | D13 | AVR |
| Arduino Nano | 5 V | A0 | D13 | AVR |
| Arduino Mega 2560 | 5 V | A0 | D13 | AVR |
| Raspberry Pi Pico | 3.3 V | GP26 | GP15 | Unavailable |
| ESP8266 NodeMCU | 3.3 V | A0 | IO4 | Unavailable |
| ESP32 DevKitC | 3.3 V | IO32 | IO23 | ESP32 |
| ESP32-S3 | 3.3 V | IO1 | IO5 | Unavailable |
| ESP32-C3 | 3.3 V | IO0 | IO5 | Unavailable |
| ESP32-C6 | 3.3 V | IO0 | IO5 | Unavailable |

The [controller mappings](src/controllers.ts) cover selected header pins. Placed boards run the Arduino API preview with GPIO, timing, averaged PWM and Serial. A native compile check builds separately and does not run the resulting firmware on the placed board.

## Wire examples

Each of the [18 sketches](src/instrumentLab.ts) demonstrates a supported transaction. Use SDA/SCL on A4/A5 for Uno and IO21/IO22 for ESP32. The examples use 3.3 V and common ground. Avoid connecting two devices at the same address on the same active branch.

| Example | Address | Observable result |
| --- | --- | --- |
| ADS1115 | 0x48 | AIN0 voltage at the selected gain. The example uses 125 µV per count. |
| AHT20 | 0x38 | Status and packed humidity and temperature after the conversion delay. |
| BME280, BMP180 | 0x76, 0x77 | Raw temperature with synthetic calibration. The BME280 example also reads normalized humidity. |
| AMG8833, MLX90640 | 0x69, 0x33 | Two center pixels of a generated thermal field. The sketches explain the different encodings. |
| Grove Digital Light, Grove Gesture | 0x29, 0x73 | Simulated lux word or gesture flag. |
| MAX30102, MLX90614 | 0x57, 0x5A | Synthetic red and IR waveform or object temperature. |
| SCD41 | 0x62 | Three measurement words with checksums after five simulated seconds. |
| VL53L0X | 0x29 | Set **Range · mm** from 450 to 1000. The bytes change from `1 194` to `3 232`. Decode with `256 * high + low`. |
| Adafruit seven-segment backpack | 0x70 | Inspect the display for 01:23. |
| MCP23017, PCF8574, PCF8575 | 0x20 | Read back port patterns and probe the output pins. |
| PCA9685 | 0x40 | Probe PWM0 for half the logic rail at 50% average duty. |
| TCA9548A | 0x70 | Select channel zero and connect a downstream device to SD0 and SC0. Switching supports one level. |

These are [selected register operations](src/instruments.ts). Full initialization sequences, production calibration and arbitrary vendor libraries can require further emulation.

## SimPort examples

The 25 **SimPort** examples use the [simulation library](simulator/include/Simtronix.h). Start from the matching example to get its GPIO order. For example, wire DS18B20 DQ to Uno D2 along with the power and ground leads.

```cpp
#include <Simtronix.h>
SimPort sensor(2);
void setup() {
  Serial.begin(9600);
  if (!sensor.begin()) Serial.println("Check wiring");
}
void loop() {
  Serial.println(sensor.read(), 2);
  delay(250);
}
```

For the supplied DS18B20 circuit the reading starts at 23 °C. Change **Temperature (°C)** to 38.5 and watch the serial output. If binding fails, check power, ground and the exact signal order. Only one module should match that combination of nets.

- **Displays** use `fill(rgb)` and `pixel(index, rgb)` with 0xRRGGBB colors and zero-based row-major indexing. Character displays and digits use `put(index, character)`. TFT, e-paper, GLCD, LED and LCD previews render output directly. Touch input, vendor command streams and panel refresh timing are outside the preview.
- **Sensors** expose temperature in °C for DS18B20 and MAX6675, distance in cm for Grove Ultrasonic, grams for HX711 and a tag number for RC522. A tag value of zero means absent.
- **Messages** use `send(byte)` and `read()`, which returns −1 for an empty queue. Enter a **Note** and choose **Send to sketch** on HC-05, HM-10 or Phone. LoRa peers must share a virtual channel. These local queues omit pairing, interference and RF propagation.
- **GPS route replay** returns latitude on channel 0 and longitude on channel 1 along four 100 m legs of a square. Change the route speed to vary the sample spacing.
- **Motor winding lab** returns current in A and voltage in V. The 120 mH, 12 Ω winding decays through a modeled clamp. Switch the diode setting from 1 to 0 to compare −0.7 V with the assumed −24 V limit. Actual peak voltage depends on the circuit.

## Other bench experiments

**RC charge and discharge** uses 10 kΩ and 10 µF. At 100 ms the voltage should reach about 63% of a step from zero. The [transient model](src/transients.ts) handles a grounded capacitor connected through resistors to fixed or driven voltages. It omits coupled capacitor networks and parasitic effects.

**Digital logic** includes the 74HC165 and 74HC595 shift registers, 74HC237, 74LS138, SN74LS48, 74HC74, SR latch, T flip-flop and SN74HC14N. Inspect [the edge and threshold rules](src/digital.ts) when troubleshooting a clock, latch or enable signal. Outputs use logic levels without package propagation delays.

For the [rover comparison](README.md#chassis-and-measurement), match the surface, geometry, drive commands and initial charge before interpreting errors. Synthetic inputs verify the calculations. Physical accuracy requires independent measurements.
