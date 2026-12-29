import { createDevice, type Target } from './hardware.ts'
import { motorDeclarations } from './motorLab.ts'
import { course, roverLab, wheelFunction } from './rover.ts'

export function scanLab(target: Target) {
  const p = roverLab(target)
  p.name = 'Scanning sonar'
  const devices = p.circuit.devices!
  const [trig, echo] = devices.find((d) => d.id === 'sonar')!.pins
  const servoPin = target === 'uno' ? 13 : 27
  devices.push({
    ...createDevice('SG90', target, new Set(), devices.length),
    id: 'scanner',
    pins: [servoPin],
    x: 99,
    z: -70,
  })
  p.circuit.course = {
    ...course(),
    start: [-50, 0, 0],
    wall: -12,
    line: [],
    obstacles: [[-43, -33]],
    sonarServo: 'scanner',
  }
  p.code = `#include <${target === 'uno' ? 'Servo' : 'ESP32Servo'}.h>
${motorDeclarations(target)}const int trig = ${trig}, echo = ${echo};
Servo head;

${wheelFunction}int rangeAt(int angle) {
  head.write(angle);
  delay(650); // Let the servo settle before firing.
  digitalWrite(trig, HIGH);
  delayMicroseconds(10);
  digitalWrite(trig, LOW);
  return pulseIn(echo, HIGH, 30000) / 58;
}

void setup() {
  Serial.begin(9600);
  pinMode(standbyPin, OUTPUT);
  pinMode(pwmA, OUTPUT);
  pinMode(pwmB, OUTPUT);
  pinMode(a1, OUTPUT);
  pinMode(a2, OUTPUT);
  pinMode(b1, OUTPUT);
  pinMode(b2, OUTPUT);
  pinMode(trig, OUTPUT);
  pinMode(echo, INPUT);
  wheels(0, 0);
  digitalWrite(standbyPin, HIGH);
  head.attach(${servoPin});

  int left = rangeAt(0);
  int right = rangeAt(180);
  head.write(90);
  delay(300);
  Serial.print("left_cm:");
  Serial.print(left);
  Serial.print(" right_cm:");
  Serial.println(right);
  if (!left || !right) {
    Serial.println("Check sonar wiring");
    return;
  }
  if (left == right || (left < 55 && right < 55)) {
    Serial.println("No clear side");
    return;
  }
  int turn = right > left ? 100 : -100;
  Serial.println(right > left ? "Turning right" : "Turning left");
  wheels(turn, -turn);
  delay(500);
  wheels(145, 145);
  delay(980);
  wheels(0, 0);
}

// Stop and run again to repeat the scan from the saved start.
void loop() { delay(100); }
`
  return p
}
