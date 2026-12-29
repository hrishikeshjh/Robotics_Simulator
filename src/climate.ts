export const climateChips = {
  'SHT31 Sensor (Adafruit SHT31-D)': {
    address: 0x44,
    label: 'Temperature · °C',
    min: -40,
    max: 125,
    value: 24,
  },
  'SHT40 Sensor (Adafruit SHT40)': {
    address: 0x44,
    label: 'Temperature · °C',
    min: -40,
    max: 125,
    value: 24,
  },
}
export function sensorWord(n: number) {
  const word = Math.max(0, Math.min(65535, Math.round(n)))
  const pair = [word >> 8, word & 255]
  let crc = 255
  for (const b of pair) {
    crc ^= b
    for (let k = 0; k < 8; k++) crc = ((crc << 1) ^ (crc & 128 ? 0x31 : 0)) & 255
  }
  return [...pair, crc]
}
export class Climate {
  private sample: number[] = []
  private ready = 0
  command(name: string, tx: number[], us: number, temp: number, rh: number) {
    const sht4 = name.startsWith('SHT40')
    const cmd = tx.length === 1 ? tx[0] : tx.length === 2 ? tx[0] * 256 + tx[1] : -1
    this.sample = []
    const conversion = sht4
      ? new Map([
          [253, 8300],
          [246, 4500],
          [224, 1600],
        ])
      : new Map([
          [0x2400, 15000],
          [0x240b, 6000],
          [0x2416, 4000],
        ])
    const delay = conversion.get(cmd)
    if (!delay) return false
    this.sample = [
      ...sensorWord(((temp + 45) * 65535) / 175),
      ...sensorWord(sht4 ? ((rh + 6) * 65535) / 125 : (rh * 65535) / 100),
    ]
    this.ready = us + delay
    return true
  }
  read(us: number, n: number) {
    if (us < this.ready) return []
    const bytes = this.sample.slice(0, n)
    this.sample = []
    return bytes
  }
}
