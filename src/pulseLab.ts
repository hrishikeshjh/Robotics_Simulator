import { start } from './circuit.ts'
import { createDevice, gpio, type Target } from './hardware.ts'
import type { Project } from './project.ts'

export function pulseLab(target: Target): Project {
  const esp = target === 'esp32'
  const pwm = esp ? 18 : 5,
    servo = esp ? 19 : 9
  const motor = createDevice('SG90', target, new Set(), 0)
  motor.pins = [servo]
  return {
    name: 'PWM & servo lab',
    lab: 'pulses',
    circuit: {
      target,
      layout: start.layout,
      devices: [motor],
      parts: start.parts.map((part) => (part.a === 'A2' ? { ...part, a: gpio(pwm, target) } : part)),
    },
    code: `#include <${esp ? 'ESP32Servo' : 'Servo'}.h>

Servo arm;
const int led = ${pwm};
const int signalPin = ${servo};

void setup() {
  pinMode(led, OUTPUT);
  arm.attach(signalPin, 500, 2500);
  // Try 64 or 192 for a different duty cycle.
  analogWrite(led, 128);
  // Try 1000 or 2000 to move the servo.
  arm.writeMicroseconds(1500);
}

void loop() {
  delay(100);
}
`,
  }
}
