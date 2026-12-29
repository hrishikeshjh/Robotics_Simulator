import { scanLab } from './scanLab.ts'
import { standardChassis } from './chassis.ts'
import { defaultPack } from './pack.ts'
import { course, wheelFunction } from './rover.ts'
import { motorDeclarations } from './motorLab.ts'
import type { Target } from './hardware.ts'
export function measurementLab(target: Target) {
  const p = scanLab(target)
  p.name = 'Rover measurement run'
  p.circuit.course = {
    ...course(),
    start: [-55, 0, 0],
    wall: -5,
    obstacles: [],
    line: [],
    grip: 85,
    pack: defaultPack(),
    chassis: {
      ...standardChassis(),
      friction: 0.32,
      drive: { kind: 'skid', wheelbase: 10, angle: 0 },
      joints: [
        { id: 'scanner', x: 4, z: 0, length: 2, angle: 0, height: 6, servo: 'scanner' },
        { id: 'sonar', parent: 'scanner', x: 0, z: 0, length: 2, angle: 0, height: 6 },
      ],
    },
  }
  p.code = `// Simulated load steps for a virtual fixture. Do not upload to a physical rover.
// Compare wheel slip, contact force and pack voltage in Serial plotter.
#include <${target === 'uno' ? 'Servo' : 'ESP32Servo'}.h>
${motorDeclarations(target)}
Servo mount;
${wheelFunction}
void setup(){
  Serial.begin(9600);
  pinMode(standbyPin, OUTPUT);
  pinMode(pwmA, OUTPUT);
  pinMode(pwmB, OUTPUT);
  pinMode(a1, OUTPUT);
  pinMode(a2, OUTPUT);
  pinMode(b1, OUTPUT);
  pinMode(b2, OUTPUT);
  wheels(0,0);
  digitalWrite(standbyPin,HIGH);
  mount.attach(${target === 'uno' ? 13 : 27});
  mount.write(60);
  delay(500);
  mount.write(90);
  Serial.println("Half drive");
  wheels(128,128);
  delay(700);
  Serial.println("Full drive");
  wheels(255,255);
  delay(1200);
  wheels(0,0);
  Serial.println("Drive off");
  delay(800);
  Serial.println("Pause and compare the trace");
}
void loop(){delay(100);}
`
  return p
}
