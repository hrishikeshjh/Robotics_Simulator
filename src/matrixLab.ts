import { matrixName } from './matrix.ts'
import { createBlock } from './blocks.ts'
import type { Circuit } from './circuit.ts'
import type { Project } from './project.ts'
import type { Target } from './hardware.ts'
export function matrixLab(target: Target): Project {
  const esp = target === 'esp32'
  const c: Circuit = { target, layout: { uno: [-26, -9], bread: [14, 41] }, parts: [], blocks: [] }
  c.blocks!.push({ ...createBlock(c, { name: matrixName }), x: 42, z: -10 })
  c.parts = ['5V', 'GND1', esp ? 'IO23' : 'D11', esp ? 'IO5' : 'D10', esp ? 'IO18' : 'D13'].map((a, i) => ({
    kind: 'wire',
    id: 'matrix' + i,
    a,
    b: 'U1:' + (i + 1),
    ohms: 0,
    color: ['#ec2722', '#242226', '#217aff', '#16a061', '#efac15'][i],
  }))
  return {
    name: 'SPI matrix',
    circuit: c,
    code: `#include <SPI.h>
const int selectPin = ${esp ? 5 : 10};

void sendRow(byte address, byte data) {
  digitalWrite(selectPin, LOW);
  SPI.transfer(address);
  SPI.transfer(data);
  digitalWrite(selectPin, HIGH);
}

void setup() {
  SPI.begin();
  SPI.beginTransaction(SPISettings(100000, MSBFIRST, SPI_MODE0));
  pinMode(selectPin, OUTPUT);
  digitalWrite(selectPin, HIGH);
  sendRow(0x0C, 1);  // normal operation
  sendRow(0x0B, 7);  // scan eight rows
  sendRow(0x09, 0);  // raw segments
}

void loop() {
  for (int col = 0; col < 8; col++) {
    for (int row = 0; row < 8; row++) {
      sendRow(row + 1, 1 << ((row + col) % 8));
    }
    delay(180);
  }
}
`,
  }
}
