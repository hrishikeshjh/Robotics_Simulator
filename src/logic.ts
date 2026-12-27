// Top view of TI 14-pin DIP packages, in counterclockwise pin order.
// Pin 7 (ground) and pin 14 (supply) use the workbench's virtual rails.
const quad = '1A 1B 1Y 2A 2B 2Y 3Y 3A 3B 4Y 4A 4B'
const cmos = '1A 1B 1Y 2Y 2A 2B 3A 3B 3Y 4Y 4A 4B'
const chips = {
  '74HC00': ['NAND', quad],
  '74HC02': ['NOR', '1Y 1A 1B 2Y 2A 2B 3A 3B 3Y 4A 4B 4Y'],
  '74HC04': ['NOT', '1A 1Y 2A 2Y 3A 3Y 4Y 4A 5Y 5A 6Y 6A'],
  '74HC08': ['AND', quad],
  '74HC11': ['AND', '1A 1B 2A 2B 2C 2Y 3Y 3A 3B 3C 1Y 1C'],
  '74HC32': ['OR', quad],
  '74HC86': ['XOR', quad],
  CD4001: ['NOR', cmos],
  CD4011: ['NAND', cmos],
  CD4081: ['AND', cmos],
} as const
export type Logic = keyof typeof chips
export const logicModels = Object.keys(chips) as Logic[]
export const isLogic = (name: string): name is Logic => Object.hasOwn(chips, name)
export const packagePin = (i: number) => (i < 6 ? i + 1 : i + 2)
export const logicDescription = (name: Logic) =>
  (name === '74HC04'
    ? 'Hex inverter'
    : (name === '74HC11' ? 'Triple 3-input ' : 'Quad 2-input ') + chips[name][0]) + ' · DIP-14'

function mapPackage(name: Logic) {
  const labels = chips[name][1].split(' ')
  const gates = labels
    .flatMap((label, output) =>
      label.endsWith('Y')
        ? [
            {
              output,
              inputs: labels.flatMap((n, i) => (n[0] === label[0] && i !== output ? [i] : [])),
            },
          ]
        : [],
    )
    .sort((a, b) => labels[a.output].localeCompare(labels[b.output]))
  return { labels, gates }
}
const packages = new Map(logicModels.map((name) => [name, mapPackage(name)]))
export const pinout = (name: Logic) => packages.get(name)!

export function logicLevel(name: Logic, bits: boolean[]) {
  switch (chips[name][0]) {
    case 'AND':
      return bits.every(Boolean)
    case 'NAND':
      return !bits.every(Boolean)
    case 'OR':
      return bits.some(Boolean)
    case 'NOR':
      return !bits.some(Boolean)
    case 'NOT':
      return !bits[0]
    case 'XOR':
      return bits[0] !== bits[1]
  }
}

export function logicSketch(name: Logic, pins: number[], variable: string, setup: string[], loop: string[]) {
  const { labels, gates } = pinout(name)
  setup.push('// ' + name + ' · pin 7 GND, pin 14 supply')
  labels.forEach((label, i) =>
    setup.push(
      'pinMode(' +
        pins[i] +
        ', ' +
        (label.endsWith('Y') ? 'INPUT' : 'OUTPUT') +
        '); // ' +
        packagePin(i) +
        ' ' +
        label,
    ),
  )
  const width = gates[0].inputs.length
  loop.push('static int ' + variable + ' = 0;')
  for (const { inputs } of gates)
    inputs.forEach((index, bit) =>
      loop.push('digitalWrite(' + pins[index] + ', (' + variable + ' >> ' + (width - bit - 1) + ') & 1);'),
    )
  loop.push('Serial.print("' + name + ' row ");', 'Serial.print(' + variable + ');')
  for (const { output } of gates)
    loop.push(
      'Serial.print(" ' + labels[output] + '= ");',
      'Serial.print(digitalRead(' + pins[output] + '));',
    )
  loop.push('Serial.println();', variable + ' = (' + variable + ' + 1) % ' + (1 << width) + ';')
}
