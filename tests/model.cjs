const assert = require('node:assert/strict')
const { buildSync } = require('esbuild')
const vm = require('node:vm')
const output = buildSync({
  stdin: {
    contents: ['model', 'types', 'flow', 'geometry', 'rich'].map((m) => 'export * from "./src/' + m + '"').join('\n'),
    resolveDir: process.cwd(),
  },
  bundle: true,
  format: 'cjs',
  write: false,
})
const mod = { exports: {} }
vm.compileFunction(output.outputFiles[0].text, ['module'])(mod)
const api = mod.exports
const camera = { panX: 72, panY: 48, zoom: 1 }
const roundtrip = (items) => api.parseBoard(api.boardText('test', items, camera, '#ffffff')).items
const old = api.seedItems()
assert.equal(roundtrip(old).length, old.length)
for (const figure of Object.keys(api.figures)) {
  const node = api.createItem('rect', { x: 0, y: 0 }, figure, 1, { ...api.DEFAULT_PREFS, figure })
  assert.equal(roundtrip([node])[0].figure, figure)
  assert(!api.figurePath(figure, 120, 80).includes('NaN'))
}
for (const route of Object.keys(api.routes)) {
  for (const mark of Object.keys(api.marks)) {
    const arrow = {
      ...api.createItem('arrow', { x: 0, y: 0 }, 'a', 1, {
        ...api.DEFAULT_PREFS,
        route,
        startMark: mark,
        endMark: 'open',
        dashed: true,
      }),
      x2: 200,
      y2: 0,
      label: 'Yes',
    }
    const [restored] = roundtrip([arrow])
    assert.equal(restored.route, route)
    assert.equal(restored.startMark, mark)
    assert.equal(restored.endMark, 'open')
    assert.equal(restored.dashed, true)
    assert.equal(restored.label, 'Yes')
    const center = api.connectionCenter({ x: 0, y: 0 }, { x: 200, y: 0 }, route)
    assert.equal(center.y !== 0, route === 'curve')
    assert(api.hitTest([restored], center, 1))
    const segments = api.arrowSegments({ x: 0, y: 0 }, { x: 200, y: 0 }, route)
    assert.equal(!!api.endpoints(segments, restored, 3)[0].d, mark !== 'none')
  }
}
const runs = [
  {
    start: 1,
    end: 3,
    format: { bold: true, italic: true, highlight: true, color: '#ff0000', link: 'https://example.com/' },
  },
]
for (const type of ['sticky', 'text', 'rect', 'diamond', 'ellipse']) {
  const item = { ...api.createItem(type, { x: 0, y: 0 }, type, 1, api.DEFAULT_PREFS), text: '一二三四', runs }
  assert.deepEqual(roundtrip([item])[0].runs, runs)
}
assert.equal(api.rebase('一二三四', '零一二三四', runs)[0].start, 2)
assert.equal(api.validLink('file:///test'), undefined)
console.log('Passed legacy, shapes, connectors, styled text and file round trips')
