/** Shared counter of inner-loop iterations, read by the benchmark. */
export const work = { units: 0 }

/**
 * Count the primes strictly below `limit`.
 * @param {number} limit - exclusive upper bound, a nonnegative integer.
 * @returns {number} how many primes are below `limit`.
 */
export function countPrimes(limit) {
  if (!Number.isInteger(limit) || limit < 0) throw new TypeError('limit must be a nonnegative integer')
  let count = 0
  for (let candidate = 2; candidate < limit; candidate++) {
    let prime = true
    for (let divisor = 2; divisor < candidate; divisor++) {
      work.units++
      if (candidate % divisor === 0) {
        prime = false
        break
      }
    }
    if (prime) count++
  }
  return count
}
