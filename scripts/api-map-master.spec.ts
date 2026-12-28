import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import * as yaml from 'js-yaml'
import { expect, it } from 'vitest'

it('exports the current revision for both branches and PR callers without a deployment credential', () => {
  const source = readFileSync(resolve(import.meta.dirname, '../.github/workflows/api-map-master.yml'), 'utf8')
  const workflow = yaml.load(source) as {
    on: Record<string, unknown>
    permissions: unknown
    jobs: { export: { steps: { uses?: string; run?: string }[] } }
  }
  expect(Object.keys(workflow.on).sort()).toEqual(['push', 'workflow_call', 'workflow_dispatch'])
  expect(workflow.on.push).toEqual({ branches: ['master', 'main'] })
  expect(workflow.on.workflow_call).toMatchObject({ outputs: { artifact: { value: '${{ jobs.export.outputs.artifact }}' } } })
  expect(workflow.permissions).toEqual({ contents: 'read' })
  expect(source).not.toMatch(/secrets[.:]|dsh-api-map-pages/u)
  const steps = workflow.jobs.export.steps
  expect(steps[0]).toMatchObject({ uses: 'actions/checkout@v7.0.1', with: { 'persist-credentials': false } })
  expect(steps).toContainEqual({ run: 'pnpm install --frozen-lockfile' })
  const run = steps.find(step => step.run?.includes('export-api-evidence.ts'))?.run
  expect(run).toContain('export-api-evidence.ts --commit "$GITHUB_SHA" --format preview --out "$RUNNER_TEMP/api-map"')
  for (const file of ['manifest', 'host', 'client', 'compositions']) expect(run).toContain(`href="${file}.json"`)
  expect(steps.at(-1)).toMatchObject({
    uses: 'actions/upload-artifact@v7.0.1',
    with: { name: '${{ steps.name.outputs.artifact }}', path: '${{ runner.temp }}/api-map', 'if-no-files-found': 'error' },
  })
})
