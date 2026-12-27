import { EdgeCapture } from './signals.ts'
import type { PinModes } from './circuit.ts'
import {
  CPU,
  avrInstruction,
  AVRIOPort,
  portBConfig,
  portCConfig,
  portDConfig,
  AVRTimer,
  timer0Config,
  timer1Config,
  timer2Config,
  AVRUSART,
  usart0Config,
} from 'avr8js'
export function machine(hex: string) {
  const flash = new Uint16Array(16384),
    bytes = new Uint8Array(flash.buffer)
  if (!hex.startsWith(':')) throw new Error('No valid firmware. Use npm run dev for the local compiler.')
  for (const line of hex.trim().split(/\r?\n/)) {
    if (line.slice(7, 9) !== '00') continue
    const address = parseInt(line.slice(3, 7), 16)
    for (let i = 0; i < parseInt(line.slice(1, 3), 16); i++)
      bytes[address + i] = parseInt(line.slice(9 + 2 * i, 11 + 2 * i), 16)
  }
  const cpu = new CPU(flash)
  const ports = [portDConfig, portBConfig, portCConfig].map((config) => new AVRIOPort(cpu, config))
  for (const c of [timer0Config, timer1Config, timer2Config]) new AVRTimer(cpu, c)
  const capture = new EdgeCapture()
  const labels = Array.from({ length: 20 }, (_, i) => (i < 14 ? 'D' + i : 'A' + (i - 14)))
  ports.forEach((port, index) => {
    const offset = [0, 8, 14][index]
    const count = index === 0 ? 8 : 6
    port.addListener(() => {
      const us = cpu.cycles / 16
      for (let bit = 0; bit < count; bit++) {
        const state = port.pinState(bit)
        capture.record(labels[offset + bit], us, state === 0 ? 0 : state === 1 ? 1 : null)
      }
    })
  })
  const uart = new AVRUSART(cpu, usart0Config, 16000000)
  let output = ''
  const input: number[] = []
  uart.onByteTransmit = (byte) => {
    output += String.fromCharCode(byte)
  }
  return {
    send(text: string) {
      input.push(...new TextEncoder().encode(text + '\n'))
    },
    step(ms: number) {
      const end = cpu.cycles + 16000 * ms
      while (cpu.cycles < end) {
        if (input.length && uart.rxEnable && !uart.rxBusy) uart.writeByte(input.shift()!)
        avrInstruction(cpu)
        cpu.tick()
      }
      const pins: Record<string, number> = {}
      const modes: PinModes = {}
      for (let i = 0; i < 20; i++) {
        const port = i < 8 ? 0 : i < 14 ? 1 : 2
        const state = ports[port].pinState(i - [0, 8, 14][port])
        const pin = labels[i]
        modes[pin] = state < 2 ? 'Output' : state === 3 ? 'Pull-up' : 'Input'
        if (state < 2) pins[pin] = state * 5
      }
      const serial = output
      output = ''
      return { ms: cpu.cycles / 16000, pins, modes, serial, signals: capture.flush() }
    },
  }
}
