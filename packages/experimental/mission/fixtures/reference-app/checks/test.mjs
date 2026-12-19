import assert from 'node:assert/strict'
import * as primes from '../src/primes.js'

assert.deepEqual(Object.keys(primes).sort(), ['countPrimes', 'work'], 'public API changed')
const expected = [[0, 0], [1, 0], [2, 0], [3, 1], [10, 4], [11, 4], [12, 5], [100, 25], [1000, 168], [7920, 1000]]
for (const [limit, count] of expected) assert.equal(primes.countPrimes(limit), count, `countPrimes(${limit})`)
assert.throws(() => primes.countPrimes(-1), TypeError)
console.log(`ok ${expected.length + 2} assertions`)
