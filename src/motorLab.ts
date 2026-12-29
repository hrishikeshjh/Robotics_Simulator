import { createBlock, terminal, type Block } from './blocks.ts'
import type { Circuit } from './circuit.ts'
import { gpio, type Target } from './hardware.ts'
import type { Project } from './project.ts'

function motorPins(target: Target) {
  const esp = target === 'esp32'
  return {
    PWMA: esp ? 25 : 5,
    AIN1: esp ? 18 : 7,
    AIN2: esp ? 19 : 8,
    PWMB: esp ? 26 : 6,
    BIN1: esp ? 21 : 9,
    BIN2: esp ? 22 : 10,
    STBY: esp ? 23 : 4,
  }
}

export function motorDeclarations(target: Target) {
  const controls = motorPins(target)
  return `// U2 switches motor power. The controller stays on.
const int pwmA = ${controls.PWMA}, pwmB = ${controls.PWMB};
const int a1 = ${controls.AIN1}, a2 = ${controls.AIN2};
const int b1 = ${controls.BIN1}, b2 = ${controls.BIN2};
const int standbyPin = ${controls.STBY};

`
}

export function motorLab(target: Target): Project {
  const esp = target === 'esp32'
  const blocks: Block[] = []
  const circuit: Circuit = { target, layout: { uno: [-44, -14], bread: [-33, 40] }, parts: [], blocks }
  function place(name: string, x: number, z: number) {
    const b = { ...createBlock(circuit, { name }), x, z }
    blocks.push(b)
    return b
  }
  const pack = place('4 x AA Battery Holder', 7, 44)
  const rocker = place('3-Pin Illuminated Rocker Switch (ON/OFF)', 48, 44)
  const bridge = place('SparkFun TB6612FNG Motor Driver', 22, -9)
  bridge.state = 1
  const motorA = place('DC Gear Motor (3-6V)', 69, -33)
  const motorB = place('DC Gear Motor (3-6V)', 69, 4)
  const pin = (name: string) => terminal(bridge, bridge.pins.indexOf(name))
  function wire(a: string, b: string, color = '#2477ff') {
    circuit.parts.push({ id: 'w' + circuit.parts.length, kind: 'wire', a, b, color, ohms: 0 })
  }
  const red = '#e33836',
    black = '#242226'
  wire(terminal(pack, 0), terminal(rocker, 0), red)
  wire(terminal(rocker, 1), pin('VM'), red)
  wire(terminal(pack, 1), 'e13', black)
  wire(pin('GND'), 'c13', black)
  wire('GND1', 'a13', black)
  wire(esp ? '3V3' : '5V', pin('VCC'), red)
  const controls = motorPins(target)
  for (const [name, n] of Object.entries(controls))
    wire(gpio(n, target), pin(name), name.startsWith('PWM') ? '#8957e5' : '#2477ff')
  wire(pin('A01'), terminal(motorA, 0), '#159961')
  wire(pin('A02'), terminal(motorA, 1), black)
  wire(pin('B01'), terminal(motorB, 0), '#e99b11')
  wire(pin('B02'), terminal(motorB, 1), black)
  return {
    name: 'Dual motor lab',
    circuit,
    code: `${motorDeclarations(target)}void setup() {
  Serial.begin(9600);
  pinMode(standbyPin, OUTPUT);
  pinMode(pwmA, OUTPUT);
  pinMode(pwmB, OUTPUT);
  pinMode(a1, OUTPUT);
  pinMode(a2, OUTPUT);
  pinMode(b1, OUTPUT);
  pinMode(b2, OUTPUT);
  digitalWrite(a1, HIGH);
  digitalWrite(a2, LOW);
  analogWrite(pwmA, 170); // 2/3 duty
  analogWrite(pwmB, 85);  // 1/3 duty
  digitalWrite(standbyPin, HIGH);
}

void loop() {
  bool reverse = (millis() / 2000) % 2;
  digitalWrite(b1, reverse ? LOW : HIGH);
  digitalWrite(b2, reverse ? HIGH : LOW);
  Serial.println(reverse ? "Command B reverse" : "Command B forward");
  delay(500);
}
`,
  }
}
