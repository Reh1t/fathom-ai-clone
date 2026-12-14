/** @jest-environment node */
import fs from 'fs'
import path from 'path'

const ROOT = path.join(__dirname, '..', '..')

function files(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? files(path.join(dir, e.name)) : [path.join(dir, e.name)],
  )
}

it('no other company\'s brand in the app or its docs', () => {
  const checked = [...files(path.join(ROOT, 'src')), path.join(ROOT, 'README.md'), path.join(ROOT, 'PRODUCT_SPECS.md')]
  const hits = checked
    .filter((f) => /\.(tsx?|md|css|json)$/.test(f))
    .filter((f) => /fathom/i.test(fs.readFileSync(f, 'utf8')))
    .map((f) => path.relative(ROOT, f))
  expect(hits).toEqual([])
})

it('the placeholder legal pages are gone, and nothing asks users to agree to them', () => {
  expect(fs.existsSync(path.join(ROOT, 'src/app/terms'))).toBe(false)
  expect(fs.existsSync(path.join(ROOT, 'src/app/privacy'))).toBe(false)
  const mentions = files(path.join(ROOT, 'src'))
    .filter((f) => /terms of service|privacy policy/i.test(fs.readFileSync(f, 'utf8')))
    .map((f) => path.relative(ROOT, f))
  expect(mentions).toEqual([])
})
