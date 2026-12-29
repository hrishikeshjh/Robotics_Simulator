import { readFileSync } from 'node:fs'
import { compareTraces } from '../src/calibration.ts'
const [a, b] = process.argv.slice(2)
if (!a || !b) throw Error('Provide simulation and hardware CSV paths')
console.table(compareTraces(readFileSync(a, 'utf8'), readFileSync(b, 'utf8')))
