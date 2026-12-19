import { countPrimes } from './primes.js'

/**
 * Render the prime count report.
 * @param {number} limit - exclusive upper bound.
 * @returns {string} an HTML fragment.
 */
export function renderReport(limit) {
  const count = countPrimes(limit)
  return [
    '<section aria-labelledby="report-title">',
    '  <h2 id="report-title">Prime report</h2>',
    `  <p><span aria-label="prime count">${count}</span> primes below ${limit}</p>`,
    '  <img src="chart.svg" alt="Distribution of primes">',
    '</section>',
  ].join('\n')
}
