import test from 'node:test'
import assert from 'node:assert/strict'
import {
  channels,
  motionCsv,
  motionPlots,
  motionSeries,
  nearestSample,
  plotSegments,
  recordMotion,
  series,
} from '../src/plot.ts'
import { pose } from '../src/rover.ts'
import { compareTraces } from '../src/calibration.ts'

test('plot groups signed samples and waits for the final newline', () => {
  assert.deepEqual(series('lux:20 error:-1\r\nlux:3e2 error:0\nlux:2'), [
    { name: 'lux', values: [20, 300] },
    { name: 'error', values: [-1, 0] },
  ])
  assert.equal(series('4\n'.repeat(300))[0].values.length, 200)
})

test('low motor currents remain distinct on the plot and in the export', () => {
  const rows = [0.021, 0.041].map((amps, i) => ({ ...pose(), elapsed: i * 100000, amps }))
  assert.deepEqual(motionSeries(rows, 'current')[0].values, [0.021, 0.041])
  const amps = channels.indexOf('amps') + 1
  assert.deepEqual(
    motionCsv(rows)
      .trim()
      .split('\n')
      .slice(1)
      .map((row) => Number(row.split(',')[amps])),
    [0.021, 0.041],
  )
})

test('position exports append x and z without moving existing columns and can be compared in cm', () => {
  const s = pose()
  const rows = recordMotion([], s)
  Object.assign(s, { x: -60, z: -10, elapsed: 200000 })
  const csv = motionCsv(recordMotion(rows, s))
  assert.equal(
    csv.split('\n')[0],
    'ms,left,right,velocity,slip,contactForce,amps,voltage,range,odometry,travel,acceleration,yawRate,x,z',
  )
  assert.deepEqual(compareTraces(csv, 'ms,x,z\n0,-80,0\n100,-70,-5'), [
    { channel: 'x', samples: 2, rmse: 0, maxError: 0 },
    { channel: 'z', samples: 2, rmse: 0, maxError: 0 },
  ])
})

test('all exported measurements are selectable and the cursor follows irregular simulation timestamps', () => {
  assert.deepEqual(new Set(Object.values(motionPlots).flatMap((plot) => [...plot.keys])), new Set(channels))
  const rows = [0, 100000, 900000].map((elapsed, i) => ({
    ...pose(),
    elapsed,
    voltage: 6 - i / 10,
    range: i * 2,
    velocity: -i * 3,
  }))
  const voltage = motionSeries(rows, 'voltage')[0]
  assert.deepEqual(voltage.values, [6, 5.9, 5.8])
  const index = nearestSample(voltage.positions, 0.2)
  assert.equal(index, 1)
  assert.equal(nearestSample(voltage.positions, 1), 2)
  assert.equal(motionSeries(rows, 'range')[0].values[index], 2)
  assert.equal(motionSeries(rows, 'velocity')[0].values[index], -3)
})

test('missing pack samples break the plot at their actual timestamps without inventing a zero', () => {
  assert.deepEqual(plotSegments([6, NaN, 5, 4], [0, 0.25, 0.75, 1], 4, 6), ['0,10 0,10', '300,60 400,110'])
  assert.deepEqual(plotSegments([NaN], [0], 0, 0), [])
  assert.deepEqual(plotSegments([0, 0], undefined, 0, 0), ['0,60 400,60'])
})
