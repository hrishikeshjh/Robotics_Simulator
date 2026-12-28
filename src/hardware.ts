import {
  isLogic,
  logicModels,
  logicDescription,
  logicSketch,
  pinout,
  packagePin,
  type Logic,
} from './logic.ts'
export type Target = 'uno' | 'esp32'
export const boards = { uno: 'Arduino Uno R3', esp32: 'ESP32 DevKitC V4' }
export const gases = ['MQ-2', 'MQ-3', 'MQ-4', 'MQ-5', 'MQ-6', 'MQ-7', 'MQ-8', 'MQ-9', 'MQ-135'] as const
export const basics = [
  'Pushbutton',
  'Limit switch',
  'Potentiometer',
  'Joystick',
  'IR line sensor',
  'Photoresistor',
  'RGB LED',
] as const
export const switches = [
  'Reed switch',
  'Toggle switch SPST',
  'Rocker switch SPST',
  'Emergency stop NC',
] as const
export const isContact = (m: string) => switches.some((n) => m === n)
export const isBasic = (m: string) => basics.some((n) => m === n) || isContact(m)
export const isSwitch = (m: string) => isContact(m) || m === 'Pushbutton' || m === 'Limit switch'
export const models = [
  ...basics,
  ...switches,
  'NTC 10K 3950',
  'Analog sensor',
  ...logicModels,
  'HC-SR04',
  'DHT11',
  'DHT22',
  'LM35',
  ...gases,
  'SG90',
  'DC motor',
  '28BYJ-48',
] as const
export type Model = (typeof models)[number]
export type Device = {
  id: string
  model: Model
  x: number
  z: number
  pins: number[]
  value: number
  humidity: number
  axisY?: number
  pressed?: boolean
  bends?: ([number, number] | null)[]
}
export type Motion = Record<string, number>
export const isMQ = (m: string) => m.startsWith('MQ-')
export const isDHT = (m: string) => m.startsWith('DHT')
export const isMotor = (m: string) => ['SG90', 'DC motor', '28BYJ-48'].includes(m)
export const isAnalog = (m: string) =>
  isMQ(m) ||
  m === 'NTC 10K 3950' ||
  m === 'Analog sensor' ||
  m === 'LM35' ||
  m === 'Potentiometer' ||
  m === 'Photoresistor' ||
  m === 'Joystick'
export const ntcOhms = (c: number) => 10000 * Math.exp(3950 * (1 / (c + 273.15) - 1 / 298.15))
export function analogFraction(d: Device, target: Target, index = 0) {
  if (d.model === 'NTC 10K 3950') {
    const resistance = ntcOhms(d.value)
    return resistance / (10000 + resistance)
  }
  if (d.model === 'LM35') return (d.value * 0.01) / (target === 'uno' ? 5 : 3.3)
  return (index === 1 ? (d.axisY ?? 50) : d.value) / 100
}
export function digitalInput(d: Device) {
  if (d.model === 'IR line sensor') return d.value < 50 ? 0 : 1
  if (d.model === 'Emergency stop NC') return d.pressed ? 1 : 0
  if (isSwitch(d.model) || d.model === 'Joystick') return d.pressed ? 0 : 1
}
export const describes: Record<Model, string> = {
  ...(Object.fromEntries(logicModels.map((m) => [m, logicDescription(m)])) as Record<Logic, string>),
  'NTC 10K 3950': 'Thermistor · 10 kΩ at 25 °C · β 3950 K',
  'Analog sensor': 'Generic 3-pin · adjustable ADC signal',
  'Reed switch': 'Magnetic contact · normally open',
  'Toggle switch SPST': 'Latching toggle · active low',
  'Rocker switch SPST': '2-pin rocker · active low',
  'Emergency stop NC': 'Latching 1 NC contact · opens on trip',
  Pushbutton: 'Momentary digital input · active low',
  'Limit switch': 'Lever switch · end stop',
  Potentiometer: '10 kΩ rotary dial · analog input',
  Joystick: 'Two analog axes & push switch',
  'IR line sensor': 'Reflectance · black line detector',
  Photoresistor: 'LDR · ambient light sensor',
  'RGB LED': 'Three-channel PWM indicator',
  'HC-SR04': 'Ultrasonic distance',
  DHT11: 'Temperature & humidity',
  DHT22: 'Temperature & humidity',
  LM35: 'Analog temperature',
  'MQ-2': 'Smoke & combustible gas',
  'MQ-3': 'Alcohol vapor',
  'MQ-4': 'Methane',
  'MQ-5': 'Natural gas & LPG',
  'MQ-6': 'LPG',
  'MQ-7': 'Carbon monoxide',
  'MQ-8': 'Hydrogen',
  'MQ-9': 'CO & combustible gas',
  'MQ-135': 'Air quality',
  SG90: 'Micro servo · 180°',
  'DC motor': 'DC gearmotor · PWM driver',
  '28BYJ-48': 'Stepper · ULN2003 driver',
}
export const signalNames = (m: Model) =>
  isLogic(m)
    ? pinout(m).labels.map((n, i) => packagePin(i) + ' · ' + n)
    : m === 'Joystick'
      ? ['VRX', 'VRY', 'SW']
      : m === 'RGB LED'
        ? ['R', 'G', 'B']
        : isSwitch(m) || m === 'IR line sensor'
          ? ['OUT']
          : m === 'HC-SR04'
            ? ['TRIG', 'ECHO']
            : m === '28BYJ-48'
              ? ['IN1', 'IN3', 'IN2', 'IN4']
              : m === 'DC motor'
                ? ['PWM', 'DIR']
                : isAnalog(m)
                  ? ['AO']
                  : m === 'SG90'
                    ? ['PWM']
                    : ['DATA']
export const espRows = [
  [
    '5V',
    'CMD',
    'SD3',
    'SD2',
    'IO13',
    'GND0',
    'IO12',
    'IO14',
    'IO27',
    'IO26',
    'IO25',
    'IO33',
    'IO32',
    'IO35',
    'IO34',
    'IO39',
    'IO36',
    'EN',
    '3V3',
  ],
  [
    'CLK',
    'SD0',
    'SD1',
    'IO15',
    'IO2',
    'IO0',
    'IO4',
    'IO16',
    'IO17',
    'IO5',
    'IO18',
    'IO19',
    'GND1',
    'IO21',
    'IO3',
    'IO1',
    'IO22',
    'IO23',
    'GND2',
  ],
]
export const gpio = (n: number, target: Target) =>
  target === 'esp32' ? 'IO' + n : n >= 14 ? 'A' + (n - 14) : 'D' + n
export function allowed(m: Model, t: Target, index: number) {
  if (isAnalog(m) && !(m === 'Joystick' && index === 2))
    return t === 'esp32'
      ? [34, 35, 32, 33, 36, 39, 25, 26, 27, 14, 13, 4, 15, 2, 12, 0]
      : [14, 15, 16, 17, 18, 19]
  if (t === 'uno' && (m === 'RGB LED' || (m === 'DC motor' && !index))) return [5, 6, 9, 10, 3, 11]
  return t === 'esp32'
    ? [
        18,
        19,
        21,
        22,
        23,
        25,
        26,
        27,
        32,
        33,
        13,
        14,
        16,
        17,
        4,
        5,
        2,
        12,
        15,
        0,
        1,
        3,
        ...((m === 'HC-SR04' && index) || (isLogic(m) && pinout(m).labels[index].endsWith('Y'))
          ? [34, 35, 36, 39]
          : []),
      ]
    : [9, 10, 8, 7, 6, 5, 4, 3, 2, 11, 12, 13, 14, 15, 16, 17, 18, 19, 0, 1]
}
export function createDevice(model: Model, t: Target, used: Set<string>, index: number): Device {
  const pins = signalNames(model).map((_, i) => {
    const pin = allowed(model, t, i).find((n) => !used.has(gpio(n, t)))
    if (pin === undefined) throw Error('No suitable free pin. Disconnect a device first.')
    used.add(gpio(pin, t))
    return pin
  })
  const locations = [
    [-38, 29],
    [43, -10],
    [49, 35],
    [-42, -55],
    [17, -56],
    [-79, -6],
    [80, -25],
    [-28, 72],
    [29, 78],
  ]
  const [x, z] = locations[index] || [70 + 44 * Math.floor((index - 9) / 4), -72 + 48 * ((index - 9) % 4)]
  return {
    id: crypto.randomUUID(),
    model,
    x,
    z,
    pins,
    value:
      model === 'NTC 10K 3950'
        ? 25
        : model === 'Analog sensor'
          ? 50
          : isSwitch(model)
            ? 0
            : isBasic(model)
              ? 50
              : model === 'HC-SR04'
                ? 65
                : isMQ(model)
                  ? 30
                  : model === 'DC motor'
                    ? 15
                    : 24,
    humidity: 53,
    ...(model === 'Joystick' ? { axisY: 50, pressed: false } : isSwitch(model) ? { pressed: false } : {}),
  }
}
export type Package = {
  name: string
  version: string
  header: string
  about: string
  depends?: string[]
  board?: Target
  optional?: boolean
}
export const catalog: Package[] = [
  {
    name: 'LiquidCrystal I2C',
    version: '1.1.2',
    header: 'LiquidCrystal_I2C.h',
    about: '16×2 display via an I²C backpack. The light meter uses address 0x27.',
  },
  {
    name: 'DHT sensor library',
    version: '1.4.7',
    header: 'DHT.h',
    about: 'Adafruit · DHT11 and DHT22 temperature and relative humidity.',
    depends: ['Adafruit Unified Sensor'],
  },
  {
    name: 'Adafruit Unified Sensor',
    version: '1.1.15',
    header: 'Adafruit_Sensor.h',
    about: 'Shared sensor types used by Adafruit drivers.',
  },
  {
    name: 'ESP32Servo',
    version: '3.2.1',
    header: 'ESP32Servo.h',
    board: 'esp32',
    about: 'Servo angle and pulse control on ESP32.',
  },
  {
    name: 'Servo',
    version: '1.3.0',
    header: 'Servo.h',
    board: 'uno',
    about: 'Arduino · Control hobby servos on the Uno.',
  },
  {
    name: 'Stepper',
    version: '1.1.3',
    header: 'Stepper.h',
    about: 'Arduino · Position a four-input stepper driver.',
  },
  {
    name: 'NewPing',
    version: '1.9.7',
    header: 'NewPing.h',
    about: 'Optional HC-SR04 helper. The example uses pulseIn() from the board core.',
    optional: true,
  },
  {
    name: 'MQUnifiedsensor',
    version: '3.0.0',
    header: 'MQUnifiedsensor.h',
    about:
      'Optional for calibrated MQ measurements on hardware. Verify only. The simulator uses raw analogRead().',
    optional: true,
  },
]
export function dependencies(names: string[]) {
  const all = new Set<string>()
  function add(name: string) {
    if (all.has(name)) return
    const lib = catalog.find((x) => x.name === name)
    if (!lib) return
    lib.depends?.forEach(add)
    all.add(name)
  }
  names.forEach(add)
  return [...all]
}
export function required(t: Target, devices: Device[], code = '') {
  const names: string[] = devices.map(({ model: m }) =>
    isDHT(m)
      ? 'DHT sensor library'
      : m === 'SG90'
        ? t === 'esp32'
          ? 'ESP32Servo'
          : 'Servo'
        : m === '28BYJ-48'
          ? 'Stepper'
          : '',
  )
  for (const match of code.matchAll(/^\s*#\s*include\s*[<"]([^">]+)[">]/gm)) {
    const lib = catalog.find((l) => l.header === match[1])
    if (lib) names.push(lib.name)
  }
  return dependencies(names)
}
export type SketchPin = {
  pin: number
  analog: boolean
  pullup: boolean
  pattern?: 'enable' | 'toggle' | 'reverse' | 'red' | 'yellow' | 'green'
}
export function sketch(t: Target, devices: Device[], indicator = false, inputs: SketchPin[] = []) {
  const headers = required(t, devices)
    .filter((n) => n !== 'Adafruit Unified Sensor')
    .map((n) => '#include <' + catalog.find((l) => l.name === n)!.header + '>')
  const globals: string[] = [],
    setup = ['Serial.begin(115200);'],
    loop: string[] = []
  const analog = (p: number) => (t === 'uno' ? 'A' + (p - 14) : String(p))
  const output = (key: string, expr: string) =>
    loop.push('Serial.print("' + key + ' ");', 'Serial.println(' + expr + ');')
  let distance = ''
  const knob = devices.find((d) => d.model === 'Potentiometer' || d.model === 'Joystick')
  const limit = devices.find((d) => d.model === 'Limit switch')
  const input = devices.find((d) => isSwitch(d.model) || d.model === 'IR line sensor')
  const adcMax = t === 'uno' ? 1023 : 4095
  const read = (pin: number) => 'analogRead(' + analog(pin) + ')'
  const scaleInput = (pin: number, n: number) => 'map(' + read(pin) + ', 0, ' + adcMax + ', 0, ' + n + ')'
  for (const [i, d] of devices.entries()) {
    const {
        model: m,
        pins: [p, q],
      } = d,
      v = 'part' + (i + 1)
    if (isLogic(m)) logicSketch(m, d.pins, v, setup, loop)
    else if (isSwitch(m) || m === 'IR line sensor') {
      setup.push('pinMode(' + p + ', ' + (isSwitch(m) ? 'INPUT_PULLUP' : 'INPUT') + ');')
      output(
        m + ' active',
        'int(digitalRead(' + p + ') == ' + (m === 'Emergency stop NC' ? 'HIGH' : 'LOW') + ')',
      )
    } else if (m === 'NTC 10K 3950') {
      loop.push('int ' + v + ' = ' + read(p) + ';')
      output('NTC (ohms)', '10000.0 * ' + v + ' / (' + adcMax + ' - ' + v + ')')
    } else if (m === 'Potentiometer' || m === 'Photoresistor' || m === 'Analog sensor')
      output(m + ' ADC', read(p))
    else if (m === 'Joystick') {
      setup.push('pinMode(' + d.pins[2] + ', INPUT_PULLUP);')
      output('Joystick X', read(p))
      output('Joystick Y', read(q))
      output('Joystick pressed', 'int(digitalRead(' + d.pins[2] + ') == LOW)')
    } else if (m === 'RGB LED') {
      const r = input
        ? 'digitalRead(' +
          input.pins[0] +
          ') == ' +
          (input.model === 'Emergency stop NC' ? 'HIGH' : 'LOW') +
          ' ? 255 : 0'
        : '(millis() / 500) % 2 ? 255 : 0'
      const values = [r, knob ? scaleInput(knob.pins[0], 255) : '64', '32']
      d.pins.forEach((pin, j) => {
        setup.push('pinMode(' + pin + ', OUTPUT);')
        loop.push('analogWrite(' + pin + ', ' + values[j] + ');')
      })
      output('RGB red', r)
    } else if (m === 'HC-SR04') {
      setup.push('pinMode(' + p + ', OUTPUT);', 'pinMode(' + q + ', INPUT);')
      distance = 'cm' + i
      loop.push(
        'digitalWrite(' + p + ', LOW);',
        'delayMicroseconds(2);',
        'digitalWrite(' + p + ', HIGH);',
        'delayMicroseconds(10);',
        'digitalWrite(' + p + ', LOW);',
        'float ' + distance + ' = pulseIn(' + q + ', HIGH, 30000) / 58.0;',
      )
      output('Distance (cm)', distance)
    } else if (isDHT(m)) {
      globals.push('DHT ' + v + '(' + p + ', ' + m + ');')
      setup.push(v + '.begin();')
      output(m + ' (C)', v + '.readTemperature()')
      output('Humidity (%)', v + '.readHumidity()')
    } else if (m === 'LM35')
      output('LM35 (C)', 'analogRead(' + analog(p) + ') * ' + (t === 'uno' ? '500.0 / 1023' : '330.0 / 4095'))
    else if (isMQ(m)) output(m + ' ADC', 'analogRead(' + analog(p) + ')')
    else if (m === 'SG90') {
      globals.push('Servo ' + v + ';')
      setup.push(v + '.attach(' + p + ');')
      loop.push(
        v +
          '.write(' +
          (knob
            ? scaleInput(knob.pins[0], 180)
            : distance
              ? 'constrain(int(' + distance + '), 0, 180)'
              : '(millis() / 1000) % 2 ? 150 : 30') +
          ');',
      )
      output('Servo (deg)', v + '.read()')
    } else if (m === 'DC motor') {
      setup.push('pinMode(' + p + ', OUTPUT);', 'pinMode(' + q + ', OUTPUT);')
      const speed =
        (limit ? 'digitalRead(' + limit.pins[0] + ') == LOW ? 0 : ' : '') +
        (knob ? scaleInput(knob.pins[0], 255) : '170')
      loop.push(
        'digitalWrite(' + q + ', LOW);',
        'int speed' + i + ' = ' + speed + ';',
        'analogWrite(' + p + ', speed' + i + ');',
      )
      output('Motor PWM', 'speed' + i)
    } else {
      globals.push('Stepper ' + v + '(2048, ' + d.pins.join(', ') + ');')
      setup.push(v + '.setSpeed(12);')
      loop.push(v + '.step(256);')
      output('Stepper steps', '256')
    }
  }
  if (
    distance &&
    indicator &&
    !inputs.some((i) => i.pin === 23) &&
    t === 'esp32' &&
    !devices.some((d) => d.pins.includes(23))
  ) {
    setup.push('pinMode(23, OUTPUT);')
    loop.push('digitalWrite(23, ' + distance + ' < 80 ? HIGH : LOW);')
  }
  const patterns = {
    enable: 'HIGH',
    toggle: '(millis() / 1000) % 2',
    reverse: '1 - (millis() / 1000) % 2',
    red: '(millis() / 1000) % 3 == 0',
    green: '(millis() / 1000) % 3 == 1',
    yellow: '(millis() / 1000) % 3 == 2',
  }
  for (const input of inputs) {
    const pin = input.pin
    if (input.pattern) {
      setup.push('pinMode(' + pin + ', OUTPUT);')
      loop.push('digitalWrite(' + pin + ', ' + patterns[input.pattern] + ');')
      output(gpio(pin, t) + ' level', 'digitalRead(' + pin + ')')
      continue
    }
    setup.push('pinMode(' + pin + ', ' + (input.pullup ? 'INPUT_PULLUP' : 'INPUT') + ');')
    output(
      gpio(pin, t) + (input.analog ? ' ADC' : ' level'),
      input.analog ? read(pin) : 'digitalRead(' + pin + ')',
    )
  }
  if (!devices.length && !inputs.length) {
    const pin = t === 'esp32' ? 23 : 'A2'
    setup.push('pinMode(' + pin + ', OUTPUT);')
    loop.push(
      'digitalWrite(' + pin + ', HIGH);',
      'Serial.println("LED on");',
      'delay(1000);',
      'digitalWrite(' + pin + ', LOW);',
      'Serial.println("LED off");',
    )
  }
  const block = (name: string, lines: string[]) => 'void ' + name + '() {\n  ' + lines.join('\n  ') + '\n}'
  return (
    [
      ...headers,
      ...globals,
      '',
      block('setup', setup),
      '',
      block('loop', [
        ...loop,
        'delay(' +
          (devices.some((d) => isDHT(d.model))
            ? 2100
            : devices.some((d) => isBasic(d.model))
              ? 100
              : devices.length
                ? 350
                : 1000) +
          ');',
      ]),
    ]
      .join('\n')
      .trim() + '\n'
  )
}
