import assert from 'node:assert/strict'
import { renderReport } from '../src/report.js'

const html = renderReport(50)
for (const img of html.match(/<img\b[^>]*>/g) ?? []) assert.match(img, /\balt="[^"]+"/, `image without alt text: ${img}`)
assert.match(html, /aria-labelledby="report-title"/, 'report section lost its label')
assert.match(html, /aria-label="prime count"/, 'prime count lost its label')
console.log('ok accessibility')
