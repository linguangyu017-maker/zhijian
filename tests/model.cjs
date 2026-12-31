const assert = require('node:assert/strict')
const { buildSync } = require('esbuild')
const vm = require('node:vm')
const output = buildSync({
  stdin: {
    contents: ['model', 'types', 'flow', 'geometry', 'rich', 'cellMedia', 'tableLayout', 'cellSelection'].map((m) => 'export * from "./src/' + m + '"').join('\n'),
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
const table = api.createItem('table', { x: 0, y: 0 }, 't', 1, api.DEFAULT_PREFS)
const [legacy] = roundtrip([{ ...table, cellMedia: undefined }])
const snapshot = { name: '测试', items: [legacy], camera, background: '#ffffff', dots: true }
assert.equal(api.sameBoard(snapshot, JSON.parse(JSON.stringify(snapshot))), true)
assert.equal(api.sameBoard(snapshot, { ...snapshot, camera: { ...camera, panX: 90 } }), false)
assert.equal(api.sameBoard(snapshot, { ...snapshot, dots: false }), false)
assert.equal(api.sameBoard(snapshot, { ...snapshot, name: '改名' }), false)
const edited = api.writeTableCell(legacy, 0, 1, '测试')
assert.equal(api.sameItems(snapshot.items, [edited]), false)
assert.equal(api.sameItems(snapshot.items, [api.writeTableCell(edited, 0, 1, '')]), true)
assert.equal(api.sameItems(snapshot.items, [api.resizeTrack(legacy, { axis: 'row', index: 1 }, 30)]), false)
assert.equal(api.sameItems(snapshot.items, [{ ...legacy, rotation: 30 }]), false)
assert.ok(legacy.cellMedia.every(m => m === null))
const image = {type:'image', src:'data:image/png;base64,AA==', name:'one'}
const video = {type:'video', src:'data:video/webm;base64,Ag==', poster:image.src, name:'two'}
const cell = {row:1,col:1}
const captioned = api.writeTableCell(legacy,1,1,'caption')
const filled = api.fillCells(captioned,cell,[image]).table
const batch = api.fillCells(filled,cell,[video,image])
assert.equal(batch.count,2)
assert.deepEqual(batch.table.cellMedia.slice(table.cols+1,table.cols+4),[image,video,image])
assert.equal(api.readCellMedia({...image,src:'https://example.com/img'}),null)
const [resized] = roundtrip([api.resizeTable(batch.table,5,6)])
assert.equal(resized.cells[7],'caption')
assert.deepEqual(resized.cellMedia.slice(7,9),[image,video])
assert.deepEqual(api.resizeTable(resized,1,1).cellMedia,[null])
assert.equal(api.fillCells(filled,cell,[video]).table.cellMedia[table.cols+1].type,'video')
assert.equal(filled.cellMedia[table.cols+1].type,'image')
const colored = api.paintTableCell(batch.table,1,1,'#eeeeee')
const originalFormat = { bold:true, color:'#ff1122', link:'https://example.com/', underline:true }
assert.deepEqual(api.setMark(originalFormat,'bold',false),{color:'#ff1122',link:'https://example.com/',underline:true})
assert.equal(originalFormat.bold,true)
const mindWithMarks = api.createItem('mind',{x:0,y:0},'mind-styles',2,api.DEFAULT_PREFS)
mindWithMarks.root.marks = {bold:true,italic:true,underline:true}
assert.deepEqual(roundtrip([mindWithMarks])[0].root.marks,mindWithMarks.root.marks)
const wider = api.resizeTrack(colored,{axis:'col',index:0},90)
const taller = api.resizeTrack(wider,{axis:'row',index:1},30)
const [inserted] = roundtrip([api.insertTableTrack(api.insertTableTrack(taller,'row',1),'col',1)])
assert.deepEqual(api.tableLayout(inserted).widths,[230,170,140,140])
assert.deepEqual(api.tableLayout(inserted).heights,[56,66,86,56])
assert.equal(inserted.cells[10],'caption')
assert.equal(inserted.cellFills[10],'#eeeeee')
assert.deepEqual(inserted.cellMedia.slice(10,12),[image,video])
assert.equal(inserted.cellMedia[5],null)
assert.equal(inserted.cells[5],'')
assert.equal(inserted.cellFills[5],'')
const [removed] = roundtrip([api.deleteTableTracks(api.deleteTableTracks(inserted,'row',[1]),'col',[1])])
for (const key of ['cells','cellFills','cellMedia','rowHeights','colWidths','w','h']) {
  assert.deepEqual(removed[key],taller[key],key)
}
const lastCell = api.deleteTableTracks(api.deleteTableTracks(inserted,'row',[0,3,1]),'col',[3,1,0])
assert.deepEqual(lastCell.cells,['caption'])
assert.deepEqual(lastCell.cellMedia,[image])
assert.deepEqual(lastCell.cellFills,['#eeeeee'])
assert.equal(lastCell.w,140)
assert.equal(lastCell.h,86)
for (const axis of ['row','col']) {
  assert.equal(api.deleteTableTracks(lastCell,axis,[0]),lastCell)
  for (const invalid of [[1.5],[-1],[1,4],[],[3,0,1,2]]) assert.equal(api.deleteTableTracks(inserted,axis,invalid),inserted)
  const locked = {...inserted,locked:true}
  assert.equal(api.deleteTableTracks(locked,axis,[1]),locked)
}
const anchor = {row:2,col:3}
const range = api.cellRange(anchor, {row:1,col:2})
assert.deepEqual(range,[anchor,{row:2,col:2},{row:1,col:3},{row:1,col:2}])
const gaps = api.toggleCell(range, {row:2,col:2})
const cropped = api.copyTableCells(inserted,gaps)
assert.deepEqual(cropped.cellMedia,[null,null,null,video])
assert.deepEqual(cropped.cells,['','','',''])
assert.deepEqual(cropped.cellFills,['','','',''])
assert.deepEqual(cropped.rowHeights,[66,86])
assert.deepEqual(cropped.colWidths,[140,140])
assert.deepEqual(api.clearCells(inserted,gaps).cellMedia[10],image)
assert.deepEqual(api.clearCells(inserted,gaps).cellMedia[11],null)
assert.deepEqual(inserted.cellMedia[11],video)
assert.deepEqual(api.toggleCell([anchor],anchor),[])
assert.deepEqual(api.tableCellAt(inserted,{x:inserted.x+215,y:inserted.y+65}),{row:1,col:0})
assert.deepEqual(api.tableLayout(api.resizeBox(inserted,'e',inserted.w,0)).widths,[460,340,280,280])
assert.equal(api.resizeTrack(inserted,{axis:'col',index:3},-999).colWidths[3],32)
assert.equal(api.resizeTrack(inserted,{axis:'row',index:3},-999).rowHeights[3],24)
const capped = api.resizeTable(table,99,99)
assert.equal(api.insertTableTrack(capped,'col',1),capped)
assert.equal(api.insertTableTrack(capped,'row',1),capped)
const [invalidSizes] = roundtrip([{...table,colWidths:[-1,0,2],rowHeights:[12]}])
assert.deepEqual(api.tableLayout(invalidSizes),api.tableLayout(legacy))
const rotatedTable = {...inserted,rotation:37}
const corner = t=>api.rotatePoint({x:t.x,y:t.y},{x:t.x+t.w/2,y:t.y+t.h/2},t.rotation)
const beforeDrag = corner(rotatedTable)
const afterDelete = corner(api.deleteTableTracks(rotatedTable,'col',[2]))
assert.ok(Math.hypot(beforeDrag.x-afterDelete.x,beforeDrag.y-afterDelete.y)<1e-6)
const afterDrag = corner(api.resizeTrack(rotatedTable,{axis:'col',index:1},75))
assert.ok(Math.hypot(beforeDrag.x-afterDrag.x,beforeDrag.y-afterDrag.y)<1e-8)
const dividerPoint = api.rotatePoint({x:rotatedTable.x+230,y:rotatedTable.y+20},
  {x:rotatedTable.x+rotatedTable.w/2,y:rotatedTable.y+rotatedTable.h/2},37)
assert.deepEqual(api.tableDividerAt(rotatedTable,dividerPoint,0.5),{axis:'col',index:0})
assert.equal(api.tableDividerAt({...rotatedTable,locked:true},dividerPoint,0.5),undefined)
console.log('Passed legacy, shapes, connectors, styled text, table layout and file round trips')
