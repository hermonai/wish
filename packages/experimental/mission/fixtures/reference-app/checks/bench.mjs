import { countPrimes, work } from '../src/primes.js'

const LIMIT = 20000
work.units = 0
const started = performance.now()
const count = countPrimes(LIMIT)
const elapsed = performance.now() - started
console.log(`counted ${count} primes below ${LIMIT}`)
console.log(`WISH_METRIC work_units=${work.units}`)
console.log(`WISH_METRIC ops_per_sec=${Math.round(1000 / Math.max(elapsed, 0.001))}`)
