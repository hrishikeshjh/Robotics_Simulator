import { resolveMounts, steering, type Angles } from './assembly.ts'
import { traction, contact, footprint, sonarOrigin, validChassis, type Chassis } from './chassis.ts'
import { discharge, validPack, type Pack } from './pack.ts'
import type { Circuit } from './circuit.ts'
import { createDevice, gpio, type Target } from './hardware.ts'
import { motorLab, motorDeclarations } from './motorLab.ts'
import { createBlock } from './blocks.ts'
import type { Project } from './project.ts'

export type XY = [number, number]
export type Course = {
  chassis?: Chassis
  pack?: Pack
  start?: [number, number, number]
  rampX?: number
  rampHeight?: number
  sonarAngle?: number
  sonarWidth?: number
  sonarServo?: string
  spacing?: number
  wall: number
  drag: number
  radius: number
  offset: number
  grip: number
  line: XY[]
  obstacles: XY[]
  manual: boolean
}
export const course = (): Course => ({
  wall: 58,
  start: [-80, 0, 0],
  rampX: 0,
  rampHeight: 0,
  sonarAngle: 0,
  spacing: 3.6,
  drag: 0,
  radius: 3.2,
  offset: 8,
  grip: 100,
  manual: false,
  line: [
    [-103, 0],
    [-48, 0],
    [-14, -10],
    [14, -10],
    [48, 0],
    [82, 0],
    [105, 0],
  ],
  obstacles: [],
})
export function timedCourse(): Course {
  const c = course()
  c.wall = 110
  c.line = c.line.slice(0, -2).concat([[67, 0]])
  return c
}
export function validCourse(o: Course) {
  const within = (v: number, min: number, max: number) => Number.isFinite(v) && v >= min && v <= max
  const points = (a: XY[], n: number) =>
    Array.isArray(a) &&
    a.length <= n &&
    a.every((p) => Array.isArray(p) && p.length === 2 && within(p[0], -110, 110) && within(p[1], -75, 75))
  return (
    !!o &&
    (o.chassis === undefined || validChassis(o.chassis)) &&
    (o.pack === undefined || validPack(o.pack)) &&
    (o.start === undefined ||
      (Array.isArray(o.start) &&
        o.start.length === 3 &&
        within(o.start[0], -100, 100) &&
        within(o.start[1], -65, 65) &&
        within(o.start[2], -180, 180))) &&
    (o.rampX === undefined || within(o.rampX, -72, 72)) &&
    (o.rampHeight === undefined || within(o.rampHeight, 0, 6)) &&
    (o.sonarAngle === undefined || within(o.sonarAngle, -90, 90)) &&
    (o.sonarWidth === undefined || within(o.sonarWidth, 0, 30)) &&
    (o.sonarServo === undefined ||
      (typeof o.sonarServo === 'string' && /^[a-z0-9-]{1,64}$/i.test(o.sonarServo))) &&
    (o.spacing === undefined || within(o.spacing, 1, 10)) &&
    within(o.wall, -40, 115) &&
    within(o.drag, 0, 90) &&
    within(o.radius, 2, 5) &&
    within(o.grip, 10, 100) &&
    within(o.offset, 4, 12) &&
    typeof o.manual === 'boolean' &&
    points(o.line, 200) &&
    points(o.obstacles, 24)
  )
}
// A smooth raised crossing spans the track. Derive the road surface
// and downhill acceleration from the same height function.
export function terrain(c: Course, x: number) {
  const phase = ((x - (c.rampX ?? 0)) * Math.PI) / 38
  const h = c.rampHeight ?? 0
  if (!h || Math.abs(phase) >= Math.PI) return { height: 0, slope: 0 }
  return { height: (h * (1 + Math.cos(phase))) / 2, slope: (-h * Math.PI * Math.sin(phase)) / 76 }
}
export type Box = { x: number; z: number; w: number; d: number }
export function walls(c: Course): Box[] {
  return [
    { x: -111, z: 0, w: 2, d: 154 },
    { x: 111, z: 0, w: 2, d: 154 },
    { x: 0, z: -76, w: 220, d: 2 },
    { x: 0, z: 76, w: 220, d: 2 },
    ...(c.wall < 110 ? [{ x: c.wall, z: 0, w: 4, d: 58 }] : []),
    ...c.obstacles.map(([x, z]) => ({ x, z, w: 16, d: 16 })),
  ]
}
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v))
function hits(x: number, z: number, b: Box) {
  return Math.hypot(Math.max(0, Math.abs(x - b.x) - b.w / 2), Math.max(0, Math.abs(z - b.z) - b.d / 2)) < 10
}
export function onLine(line: XY[], x: number, z: number) {
  for (let i = 1; i < line.length; i++) {
    const [a, b] = line[i - 1],
      dx = line[i][0] - a,
      dz = line[i][1] - b
    const t = clamp(((x - a) * dx + (z - b) * dz) / (dx * dx + dz * dz || 1), 0, 1)
    if ((x - a - t * dx) ** 2 + (z - b - t * dz) ** 2 <= 2.4 ** 2) return true
  }
  return false
}
function ray(x: number, z: number, dx: number, dz: number, b: Box) {
  const nearX = (b.x - x - b.w / 2) / (dx || 1e-12),
    farX = (b.x - x + b.w / 2) / (dx || 1e-12)
  const nearZ = (b.z - z - b.d / 2) / (dz || 1e-12),
    farZ = (b.z - z + b.d / 2) / (dz || 1e-12)
  const entry = Math.max(0, Math.min(nearX, farX), Math.min(nearZ, farZ))
  return entry <= Math.min(Math.max(nearX, farX), Math.max(nearZ, farZ)) ? entry : Infinity
}
// The closest point in a rectangular footprint clipped by a sector is
// either the nearest point on the box or an intersection with a sector edge.
function firstEcho(x: number, z: number, bearing: number, width: number, boxes: Box[]) {
  const dx = Math.cos(bearing),
    dz = Math.sin(bearing)
  let distance = Infinity,
    offset = 0
  const half = (width * Math.PI) / 360
  if (!half) {
    for (const b of boxes) distance = Math.min(distance, ray(x, z, dx, dz, b))
  } else {
    const threshold = Math.cos(half)
    for (const b of boxes) {
      const u = clamp(x, b.x - b.w / 2, b.x + b.w / 2) - x
      const v = clamp(z, b.z - b.d / 2, b.z + b.d / 2) - z
      const nearest = Math.hypot(u, v)
      const forward = dx * u + dz * v
      if (nearest < distance && forward >= nearest * threshold) {
        distance = nearest
        offset = Math.atan2(dx * v - dz * u, forward)
      }
    }
    for (const edge of [-half, half]) {
      const ex = Math.cos(bearing + edge),
        ez = Math.sin(bearing + edge)
      for (const b of boxes) {
        const hit = ray(x, z, ex, ez, b)
        if (hit < distance) {
          distance = hit
          offset = edge
        }
      }
    }
  }
  return { range: clamp(distance, 2, 400), offset }
}

// A servo carried by the arm already contributes to the resolved joint angle.
// Apply the optional head servo only if it is independent of that chain.
function headPan(c: Course, angles: Angles, armAngle: number) {
  const mount = c.sonarServo
  const arm = (armAngle * 180) / Math.PI
  if (!mount || !Object.hasOwn(angles, mount)) return arm
  let id: string | undefined = 'sonar'
  const joints = c.chassis?.joints ?? []
  for (let i = joints.length - 1; i >= 0 && id; i--) {
    if (joints[i].id !== id) continue
    if (joints[i].servo === mount) return arm
    id = joints[i].parent
  }
  return arm + angles[mount] - 90
}

export function pose(c?: Course) {
  const [x, z, heading] = c?.start ?? [-80, 0, 0]
  return {
    x,
    z,
    yaw: (heading * Math.PI) / 180,
    elapsed: 0,
    finish: 0,
    laps: 0,
    lastGate: 0,
    cleanFinish: false,
    previousFaults: 0,
    gateReady: false,
    left: 0,
    right: 0,
    ground: [0, 0],
    slip: 0,
    turns: [0, 0],
    ticks: [0, 0],
    range: 0,
    echoOffset: 0,
    pan: 0,
    angles: {} as Angles,
    ir: [0, 0],
    travel: 0,
    velocity: 0,
    acceleration: 0,
    yawRate: 0,
    odometry: 0,
    impact: 0,
    contactForce: 0,
    hits: 0,
    blocked: false,
    lost: false,
    departures: 0,
    charge: c?.pack?.initial ?? 100,
    amps: 0,
    voltage: NaN,
  }
}
export type Pose = ReturnType<typeof pose>
export function sampleWorld(s: Pose, c: Course, boxes = walls(c)) {
  const dx = Math.cos(s.yaw),
    dz = Math.sin(s.yaw)
  const mounts = resolveMounts(c.chassis, s.angles)
  const sonar = mounts.get('sonar')
  const origin = sonarOrigin(s, c.chassis, sonar)
  s.pan = headPan(c, s.angles, sonar?.angle ?? 0)
  const bearing = s.yaw + (((c.sonarAngle ?? 0) + s.pan) * Math.PI) / 180
  const echo = firstEcho(
    origin.x + Math.cos(bearing) * 2,
    origin.z + Math.sin(bearing) * 2,
    bearing,
    c.sonarWidth ?? 0,
    boxes,
  )
  s.range = echo.range
  s.echoOffset = echo.offset
  const half = (c.spacing ?? 3.6) / 2
  s.ir = [-half, half].map((k, i) => {
    const m = mounts.get(i ? 'line-right' : 'line-left')
    const x = m?.x ?? c.offset,
      z = m?.z ?? k
    return Number(onLine(c.line, s.x + dx * x - dz * z, s.z + dz * x + dx * z))
  })
  const lost = c.line.length > 1 && !s.ir[0] && !s.ir[1]
  if (lost && !s.lost) s.departures++
  s.lost = lost
  return s
}

// Preserve the original CLK phase. DT leads CLK by a quarter cycle going forward.
const phases = [[0, 0], [0, 1], [1, 1], [1, 0]] as const
const phaseAt = (step: number) => phases[((step % 4) + 4) % 4]
const pulsesPerTurn = 20
const stepsPerTurn = pulsesPerTurn * 4
export const encoderLevels = (turns: number) => phaseAt(Math.floor(turns * stepsPerTurn))
type EncoderEdge = (wheel: number, channel: number, level: 0 | 1, elapsed: number) => void

// Centimetres, seconds and radians. Integrate differential drive in short
// substeps so an Arduino delay cannot teleport the chassis through a wall.
export function advanceRover(
  s: Pose,
  c: Course,
  volts: number[],
  us: number,
  edge?: EncoderEdge,
  packFeeds: boolean[] = [true, true],
) {
  const panels = c.chassis && footprint(c.chassis, c.radius)
  const boxes = walls(c)
  const driveMode = c.chassis?.drive
  const steer = steering(driveMode, s.angles)
  for (let elapsed = 0; elapsed < us;) {
    const step = Math.min(c.chassis ? 1000 : 2000, us - elapsed),
      dt = step / 1e6
    elapsed += step
    s.elapsed += step
    const speed = [s.left, s.right]
    const grade = terrain(c, s.x).slope * Math.cos(s.yaw)
    const incline = Math.atan(grade)
    const gravityRPM = (-981 * Math.sin(incline) * 60) / (Math.PI * 2 * c.radius)
    s.amps = 0
    for (let i = 0; i < 2; i++) {
      const drive = !packFeeds[i] || s.charge > 0 ? clamp(volts[i] / 6, -1, 1) : 0
      const load = i === 0 ? c.drag / 100 : 0
      const stall = c.chassis && s.blocked && Math.abs(drive) > 0 ? Math.min(1, c.chassis.friction) : 0
      const reverse = i === 0 ? c.chassis?.reverseLeft : c.chassis?.reverseRight
      const rpm = (drive * 180 * (1 - load) * (reverse ? -1 : 1)) / (c.chassis?.driveRatio ?? 1)
      if (packFeeds[i])
        s.amps +=
          Math.abs(drive) *
          (0.14 + 0.7 * Math.max(load, stall) + 0.45 * Math.min(1, Math.abs(rpm - speed[i]) / 180))
      const tau = drive ? 0.105 : 0.23
      speed[i] += (rpm + gravityRPM * tau - speed[i]) * (1 - Math.exp(-dt / tau))
      const start = s.turns[i] * stepsPerTurn
      s.turns[i] += (speed[i] * dt) / 60
      const end = s.turns[i] * stepsPerTurn
      const crossings = Math.floor(end) - Math.floor(start)
      if (edge && crossings) {
        // Interpolate crossings so fast wheels can emit several edges per substep.
        const dir = Math.sign(crossings)
        for (let n = 0; n < Math.abs(crossings); n++) {
          const k = Math.floor(start) + dir * n
          const boundary = dir > 0 ? k + 1 : k
          const time = elapsed - step + Math.round((step * (boundary - start)) / (end - start))
          const next = phaseAt(k + dir)
          const channel = phaseAt(k)[0] !== next[0] ? 0 : 1
          edge(i, channel, next[channel], time)
        }
      }
      s.ticks[i] = Math.trunc(s.turns[i] * pulsesPerTurn)
    }
    s.charge = discharge(s.charge, s.amps, dt, c.pack?.capacity ?? 2000)
    s.left = speed[0]
    s.right = speed[1]
    const factor = (dt * Math.PI * 2 * c.radius * c.grip) / 6000
    let move = ((s.left + s.right) * factor) / 2
    let turn = ((s.left - s.right) * factor) / 15
    if (c.chassis) {
      for (let i = 0; i < 2; i++) {
        const speedAtRim = (speed[i] * factor) / dt
        s.ground[i] = traction(s.ground[i], speedAtRim, dt, c.chassis, incline)
      }
      move = ((s.ground[0] + s.ground[1]) * dt) / 2
      turn =
        driveMode?.kind === 'steer'
          ? (move * Math.tan(steer)) / driveMode.wheelbase
          : ((s.ground[0] - s.ground[1]) * dt) /
            (c.chassis.track + (driveMode?.kind === 'skid' ? driveMode.wheelbase * 0.25 : 0))
    }
    const projected = move * Math.cos(incline)
    const x = s.x + projected * Math.cos(s.yaw + turn / 2),
      z = s.z + projected * Math.sin(s.yaw + turn / 2)
    const blocked = boxes.some((b) =>
      panels ? panels.some((p) => contact(p, x, z, s.yaw + turn, b)) : hits(x, z, b),
    )
    if (!blocked || !panels) s.yaw += turn
    if (blocked && !s.blocked) s.hits++
    if (blocked && panels) {
      if (!s.blocked) {
        let lo = 0,
          hi = 1
        for (let i = 0; i < 16; i++) {
          const f = (lo + hi) / 2
          if (
            boxes.some((b) =>
              panels.some((p) => contact(p, s.x + (x - s.x) * f, s.z + (z - s.z) * f, s.yaw + turn * f, b)),
            )
          )
            hi = f
          else lo = f
        }
        s.x += (x - s.x) * lo
        s.z += (z - s.z) * lo
        s.yaw += turn * lo
        s.travel += Math.abs(move) * lo
      }
      s.ground.fill(0)
    }
    if (c.chassis) {
      const mass = c.chassis.mass / 1000
      if (blocked && !s.blocked) s.impact = (mass * Math.abs(move / dt)) / 100
      s.contactForce = blocked
        ? Math.min(4, mass * 9.81 * c.chassis.friction) *
          Math.min(1, (Math.abs(volts[0]) + Math.abs(volts[1])) / 12)
        : 0
    }
    // Compare actual wheel rim speed with ground progress after the contact
    // solver has stopped a blocked wheel. Grip must not scale both readings.
    s.slip = 0
    for (let i = 0; i < 2; i++) {
      const rim = (speed[i] * Math.PI * c.radius) / 30
      const groundSpeed = blocked ? 0 : c.chassis ? s.ground[i] : (rim * c.grip) / 100
      s.slip += Math.abs(rim - groundSpeed) / 2
    }
    const velocity = blocked ? 0 : move / dt
    s.acceleration = (velocity - s.velocity) / dt / 100
    s.velocity = velocity
    s.yawRate = blocked && panels ? 0 : ((turn / dt) * 180) / Math.PI
    s.odometry += Math.abs(((s.left + s.right) * Math.PI * c.radius * dt) / 60)
    s.blocked = blocked
    if (!blocked) {
      s.x = x
      s.z = z
      s.travel += Math.abs(move)
      const finish = c.line.at(-1)
      if (finish && c.line.length > 1) {
        const distance = Math.hypot(finish[0] - x, finish[1] - z)
        if (distance > 25) s.gateReady = true
        if (s.gateReady && distance <= 10) {
          s.laps++
          s.finish = (s.elapsed - s.lastGate) / 1e6
          s.lastGate = s.elapsed
          s.cleanFinish = s.hits + s.departures === s.previousFaults
          s.previousFaults = s.hits + s.departures
          s.gateReady = false
        }
      }
    }
  }
  sampleWorld(s, c, boxes)
}
export function wheelVoltage(c: Circuit, read: (pin: string) => unknown) {
  return ['U4', 'U5'].map((id) => {
    const motor = c.blocks?.find((b) => b.id === id && b.name === 'DC Gear Motor (3-6V)')
    const a = read(id + ':1'),
      b = read(id + ':2')
    return motor && typeof a === 'number' && typeof b === 'number' ? a - b : 0
  })
}
export const wheelFunction = `void wheels(int left, int right) {
  digitalWrite(a1, left >= 0);
  digitalWrite(a2, left < 0);
  digitalWrite(b1, right >= 0);
  digitalWrite(b2, right < 0);
  analogWrite(pwmA, left < 0 ? -left : left);
  analogWrite(pwmB, right < 0 ? -right : right);
}

`
export function roverLab(target: Target): Project {
  const p = motorLab(target),
    c = p.circuit,
    esp = target === 'esp32'
  p.name = 'Rover course'
  c.course = course()
  const [trig, echo, left, right, encL, encR] = esp ? [16, 17, 32, 33, 34, 35] : [11, 12, 14, 15, 2, 3]
  c.devices = [
    ['sonar', [trig, echo]],
    ['line-left', [left]],
    ['line-right', [right]],
  ].map(([id, pins], i) => ({
    ...createDevice(i === 0 ? 'HC-SR04' : 'IR line sensor', target, new Set(), i),
    id: String(id),
    pins: pins as number[],
    x: -47 + i * 49,
    z: -70,
  }))
  for (const [i, n] of [encL, encR].entries()) {
    const encoder = createBlock(c, { name: 'Rotary Encoder Knob with Push Button' })
    encoder.x = -100
    encoder.z = -32 + i * 37
    encoder.note = i ? 'Right encoder' : 'Left encoder'
    c.blocks!.push(encoder)
    c.parts.push({
      id: 'enc' + i,
      kind: 'wire',
      a: encoder.id + ':1',
      b: gpio(n, target),
      color: '#9756d4',
      ohms: 0,
    })
  }
  p.code =
    motorDeclarations(target) +
    `const int trig = ${trig}, echo = ${echo};
const int irL = ${left}, irR = ${right};
const int encL = ${encL}, encR = ${encR};
const int stopCm = 24;
// Tune steering gains and compare error in the serial plotter.
const float kp = 65, ki = 4, kd = 0.22;
float integral = 0;
int previous = 0, ticksL = 0, ticksR = 0;
unsigned long lastSample = 0;

void sampleWheels() {
  int oldL = digitalRead(encL), oldR = digitalRead(encR);
  for (int i = 0; i < 30; i++) {
    delay(1);
    int l = digitalRead(encL), r = digitalRead(encR);
    if (l && !oldL) ticksL++;
    if (r && !oldR) ticksR++;
    oldL = l;
    oldR = r;
  }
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
  pinMode(irL, INPUT);
  pinMode(irR, INPUT);
  pinMode(encL, INPUT);
  pinMode(encR, INPUT);
  digitalWrite(standbyPin, HIGH);
}

${wheelFunction}void loop() {
  digitalWrite(trig, HIGH);
  delayMicroseconds(10);
  digitalWrite(trig, LOW);
  int cm = pulseIn(echo, HIGH, 30000) / 58;
  int error = digitalRead(irR) - digitalRead(irL);
  Serial.print("cm:");
  Serial.print(cm);
  Serial.print(" error:");
  Serial.print(error);
  Serial.print(" ticksL:");
  Serial.print(ticksL);
  Serial.print(" ticksR:");
  Serial.println(ticksR);
  unsigned long now = millis();
  float dt = (now - lastSample) / 1000.0;
  if (dt < 0.001 || dt > 0.2) dt = 0.03;
  lastSample = now;
  if (cm < stopCm) {
    integral = previous = 0;
    wheels(0, 0);
    delay(240);
    wheels(110, -110);
    delay(430);
  } else {
    integral = constrain(integral + error * dt, -2.0f, 2.0f);
    float slope = (error - previous) / dt;
    previous = error;
    int correction = constrain(int(kp * error + ki * integral + kd * slope), -95, 95);
    wheels(158 + correction, 158 - correction);
  }
  sampleWheels();
}
`
  return p
}
