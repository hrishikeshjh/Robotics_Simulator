import { createBlock, terminal } from './blocks.ts'
import { gpio, type Target } from './hardware.ts'
import type { Circuit } from './circuit.ts'
import { ports } from './ports.ts'
import type { Project } from './project.ts'
export function portLab(name: string, target: Target): Project {
  const spec = ports[name]
  const c: Circuit = { target, layout: { uno: [-42, 0], bread: [22, 45] }, parts: [], blocks: [] }
  const b = createBlock(c, { name })
  b.x = 34
  b.z = -6
  c.blocks!.push(b)
  const pins = (
    target === 'uno'
      ? [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13]
      : [13, 14, 16, 17, 18, 19, 21, 22, 23, 25, 26, 27]
  ).slice(0, spec.lines.split(' ').length)
  function link(label: string, pin: string, color: string) {
    c.parts.push({
      kind: 'wire',
      id: 'p' + c.parts.length,
      a: terminal(b, b.pins.indexOf(label)),
      b: pin,
      ohms: 0,
      color,
    })
  }
  for (const g of ['GND', 'VSS']) if (b.pins.includes(g)) link(g, 'GND1', '#232330')
  for (const v of ['VCC', '3V3', 'VDD']) if (b.pins.includes(v)) link(v, '3V3', '#ed3838')
  spec.lines
    .split(' ')
    .forEach((s, i) => link(s, gpio(pins[i], target), ['#246afa', '#159358', '#fa841f', '#8135dd'][i % 4]))
  const w = spec.width ?? 1,
    h = spec.height ?? 1
  let body = ''
  if (spec.kind === 'gps')
    body = `Serial.print("latitude:");
  Serial.print(port.read(0),6);
  Serial.print(" longitude:");
  Serial.println(port.read(1),6);`
  else if (spec.kind === 'winding')
    body = `// 120 mH, 12 ohm model. Toggle the diode on U1.
  digitalWrite(${pins[0]},frame%100<50?HIGH:LOW);
  delay(1);
  Serial.print("amps:");
  Serial.print(port.read(0),4);
  Serial.print(" winding_V:");
  Serial.println(port.read(1),2);`
  else if (spec.kind === 'sensor') body = 'Serial.print("sample:");\n  Serial.println(port.read(), 4);'
  else if (spec.kind === 'radio') {
    b.note = 'Ping'
    body =
      '// Change Note in U1, click outside the field, then Send to sketch.\n  int data = int(port.read());\n  if (data >= 0) { port.send(data); Serial.println(data); }'
  } else if (spec.kind === 'digits') body = 'for(int i=0;i<4;i++) port.put(i, 48+(frame+i)%10);'
  else if (spec.kind === 'text')
    body =
      'const char *s = "SIMTRONIX";\n  for(int i=0;i<9;i++) port.put(i,s[i]);\n  port.put(' +
      w +
      ',48+frame%10);'
  else if (spec.kind === 'bar') body = 'for(int i=0;i<10;i++) port.pixel(i,i<=frame%10 ? 0x22cc66 : 0);'
  else if (h === 1 && w === 1) body = 'port.fill(frame%2 ? 0xff7025 : 0x266aff);'
  else if (w <= 12) body = 'port.fill(0);\n  port.pixel(frame%' + w * h + ',0x22ff77);'
  else
    body =
      'port.fill(0xffffff);\n  int x = (frame*4)%' +
      (w - 24) +
      ';\n  for(int y=0;y<24;y++)\n    for(int j=0;j<24;j++)\n      port.pixel((y+' +
      (h / 2 - 12) +
      ')*' +
      w +
      ' + x + j,frame%2 ? 0xf02020 : 0x152544);'
  return {
    name: name.slice(0, 65),
    circuit: c,
    code: `// Simulation API · inspect U1 via Add parts → On bench.
// GPIO order: ${spec.lines}. This sketch needs the Simtronix runtime.
#include <Simtronix.h>
SimPort port(${pins.join(', ')});
int frame = 0;
void setup() {
  Serial.begin(9600);${spec.kind === 'winding' ? '\n  pinMode(' + pins[0] + ', OUTPUT);' : ''}
}
void loop() {
  if (!port.begin()) {
    Serial.println("Check power and signal order");
    delay(500);
    return;
  }
  ${body}
  frame = (frame+1)%10000;
  ${spec.kind === 'winding' ? '' : 'delay(' + (spec.kind === 'radio' ? 40 : 200) + ');'}
}
`,
  }
}
