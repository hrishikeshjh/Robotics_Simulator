import { test } from 'node:test'
import assert from 'node:assert/strict'
import { decode } from '../src/decode.ts'
import { EdgeCapture } from '../src/signals.ts'
test('clocked capture distinguishes an I²C read address and final NACK from SPI octets', () => {
  const cap = new EdgeCapture()
  cap.record('clk', 0, 1)
  cap.record('data', 0, 1)
  cap.record('data', 1, 0)
  let us = 2
  for (const bit of '010001110101010101') {
    cap.record('clk', us, 0)
    cap.record('data', us + 1, bit === '1' ? 1 : 0)
    cap.record('clk', us + 2, 1)
    us += 4
  }
  const r = cap.flush()
  assert.deepEqual(
    decode('I²C', r.data.edges, r.clk.edges, 0, us).map((w) => w.text),
    ['0x23 R ACK', '0xAA NACK'],
  )
  assert.equal(decode('SPI', r.data.edges, r.clk.edges, 0, us)[0].text, '0x47')
})
test('UART decoder checks idle, start, stop and partial frames at the selected baud', () => {
  const cap = new EdgeCapture()
  for (const [i, b] of Array.from('10100000101').entries()) cap.record('tx', i * 100, b === '1' ? 1 : 0)
  const tx = cap.flush().tx.edges
  assert.equal(decode('UART', tx, [], 0, 1200, 10000)[0].text, '0x41 A')
  assert.deepEqual(decode('UART', tx, [], 0, 980, 10000), [])
  tx.pop()
  assert.equal(decode('UART', tx, [], 0, 1200, 10000)[0].text, 'Framing error')
})
