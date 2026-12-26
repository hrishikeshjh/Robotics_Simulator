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
export const isBasic = (m: string) => basics.some((n) => m === n)
export const isSwitch = (m: string) => m === 'Pushbutton' || m === 'Limit switch'
export const models = [
  ...basics,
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
  isMQ(m) || m === 'LM35' || m === 'Potentiometer' || m === 'Photoresistor' || m === 'Joystick'
export const describes: Record<Model, string> = {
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
  m === 'Joystick'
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
        ...(m === 'HC-SR04' && index ? [34, 35, 36, 39] : []),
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
    value: isSwitch(model)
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
