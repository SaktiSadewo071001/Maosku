// Jalankan setelah build dengan node tests/loans-browser.js.
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { once } from 'node:events'
import { chromium } from 'playwright-core'
import { readFileSync } from 'node:fs'
import sharp from 'sharp'
import { prepareZXingModule, writeBarcode } from 'zxing-wasm/writer'
import { createApp } from '../server/index.js'

Object.assign(process.env, { NODE_ENV: 'test', DEMO: '1', HOST: '127.0.0.1' })
const db = new DatabaseSync(':memory:')
const server = createApp(db).listen(0, '127.0.0.1')
await once(server, 'listening')
const baseURL = 'http://127.0.0.1:' + server.address().port
let browser
try {
  browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' })
  const member = await browser.newPage({ baseURL, viewport: { width: 360, height: 740 } })
  const staff = await browser.newPage({ baseURL, viewport: { width: 360, height: 740 } })
  const errors = []
  for (const page of [member, staff]) {
    page.setDefaultTimeout(5000)
    page.on('pageerror', e => errors.push(e.message))
  }
  async function post(page, path, data) {
    const response = await page.request.post('/api/' + path, { data, headers: { Origin: baseURL } })
    const result = await response.json()
    assert.ok(response.ok(), result.error)
    return result
  }
  const button = (page, name) => page.getByRole('button', { name, exact: true })
  const checkWidth = async page => {
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), page.url())
  }
  await post(member, 'login', { id: 'anggota', password: 'Maosku123!' })
  await post(staff, 'login', { id: 'admin', password: 'Maosku123!' })
  const copy = db.prepare("SELECT * FROM copies WHERE condition='baik' LIMIT 1").get()
  const { loan } = await post(member, 'reserve', { bookId: copy.bookId, branchId: copy.branchId })
  await member.goto('/#rak')
  await member.addStyleTag({ content: 'html { font-size: 125% !important }' })
  await member.getByText(loan.id, { exact: true }).waitFor()
  assert.ok((await member.locator('.shelf-details').innerText()).includes(loan.copyId))
  await checkWidth(member)
  // Use the real membership card and a separate linear book barcode.
  await member.goto('/#akun')
  const qr = await member.locator('.acct-card img').getAttribute('src')
  const card = await sharp(Buffer.from(qr.split(',')[1], 'base64'))
    .resize(700,700).rotate(90).jpeg({quality:80}).toBuffer()
  await member.goto('/#rak')
  prepareZXingModule({ overrides: {
    wasmBinary: readFileSync(new URL(import.meta.resolve('zxing-wasm/writer/zxing_writer.wasm')))
  }})
  const barcode = await writeBarcode(loan.copyId, {format:'Code128',scale:4})
  const book = await sharp(Buffer.from(await barcode.image.arrayBuffer())).jpeg().toBuffer()
  const cardCode = await writeBarcode('anggota', {format:'Code128',scale:4})
  const linearCard = await sharp(Buffer.from(await cardCode.image.arrayBuffer())).jpeg().toBuffer()
  const ambiguous = await sharp({create:{width:1600,height:800,channels:3,background:'white'}})
    .composite([{input:card,left:20,top:50},{input:book,left:800,top:200}]).jpeg().toBuffer()
  const blank = await sharp({create:{width:128,height:128,channels:3,background:'white'}}).jpeg().toBuffer()
  await staff.addInitScript(() => {
    window.cameraCalls = 0
    Object.defineProperty(window, 'BarcodeDetector', {value:undefined})
    Object.defineProperty(navigator, 'mediaDevices', {value:{
      getUserMedia: () => { window.cameraCalls++; throw Error('Izin kamera diblokir') }
    }})
  })
  const requests = []
  staff.on('request', req=>{
    // Local blob URLs are images resolved from memory, not network requests.
    const url = new URL(req.url())
    if (url.protocol !== 'blob:') requests.push({origin:url.origin,path:url.pathname,method:req.method()})
  })
  async function photo(name, buffer, camera=true) {
    const [chooser] = await Promise.all([
      staff.waitForEvent('filechooser'), button(staff, name).click()
    ])
    assert.equal(await chooser.element().getAttribute('capture'),camera?'environment':null)
    assert.equal(await chooser.element().getAttribute('accept'),'image/*')
    await chooser.setFiles({name:'kartu.jpg',mimeType:'image/jpeg',buffer})
  }
  async function expectCode(field, value) {
    await staff.waitForFunction(({field,value})=>document.querySelector('input[name="'+field+'"]')?.value===value,{field,value})
  }
  await staff.goto('/#sirkulasi')
  const enlarged = await staff.addStyleTag({ content: 'html { font-size: 125% !important }' })
  await staff.getByText(loan.id, { exact: true }).waitFor()
  await checkWidth(staff)
  const search = staff.getByLabel('Kode anggota, reservasi, atau eksemplar')
  await photo('Foto kartu atau kode',card)
  await expectCode('scan','anggota')
  assert.equal(await staff.evaluate(()=>window.cameraCalls),0)
  assert.deepEqual(requests.filter(r=>r.origin!==baseURL || r.method!=='GET'),[])
  assert.equal(await button(staff,'Serahkan buku').count(),0)
  await search.press('Enter')
  await button(staff, 'Serahkan buku').click()
  await photo('Foto barcode buku',book)
  await expectCode('copyId',loan.copyId)
  await staff.getByLabel('Barcode eksemplar').press('Enter')
  await staff.locator('button:focus').filter({ hasText: 'Konfirmasi pengambilan' }).waitFor()
  await checkWidth(staff)
  await button(staff, 'Konfirmasi pengambilan').click()
  await staff.getByRole('dialog').waitFor({ state: 'hidden' })
  await member.reload()
  await member.getByText('Buku fisik', { exact: true }).first().waitFor()
  await search.fill(loan.copyId)
  await search.press('Enter')
  await button(staff, 'Terima buku').click()
  await button(staff, 'Konfirmasi pengembalian').click()
  await staff.getByRole('dialog').waitFor({ state: 'hidden' })
  assert.equal(db.prepare('SELECT status FROM loans WHERE id=?').get(loan.id).status, 'returned')
  await button(staff, 'Pinjam langsung').click()
  await staff.getByLabel('Nomor anggota').fill('lama')
  await photo('Foto kartu anggota',blank)
  await staff.getByRole('alert').filter({hasText:'tidak terbaca'}).waitFor()
  assert.equal(await staff.getByLabel('Nomor anggota').inputValue(),'')
  await photo('Foto kartu anggota',ambiguous)
  await staff.getByRole('alert').filter({hasText:'beberapa kode'}).waitFor()
  assert.equal(await staff.getByLabel('Nomor anggota').inputValue(),'')
  await photo('Pilih foto kartu anggota',card,false)
  await expectCode('userId','anggota')
  await staff.getByLabel('Nomor anggota').fill('')
  await photo('Foto kartu anggota',linearCard)
  await expectCode('userId','anggota')
  await photo('Foto barcode buku',book)
  await expectCode('copyId',loan.copyId)
  assert.equal(await staff.evaluate(()=>window.cameraCalls),0)
  await checkWidth(staff)
  await staff.locator('.toast.shown').waitFor({state:'hidden'})
  await staff.setViewportSize({width:390,height:930})
  await enlarged.evaluate(style=>style.remove())
  await staff.evaluate(()=>window.scrollTo(0,0))
  await staff.screenshot({path:'test-results/pindai-kartu.png'})
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM loans WHERE status='active'").get().n,0)
  await button(staff, 'Periksa pinjaman').click()
  await button(staff, 'Konfirmasi pinjaman').click()
  await staff.getByRole('dialog').waitFor({ state: 'hidden' })
  await checkWidth(staff)
  const digital = db.prepare('SELECT id FROM books WHERE digital>0 LIMIT 1').get()
  await post(member, 'borrow', { bookId: digital.id })
  await member.reload()
  await button(member, 'Baca').click()
  const article = member.locator('.shelf-text')
  await article.waitFor()
  const size = () => article.evaluate(el => parseFloat(getComputedStyle(el).fontSize))
  const before = await size()
  await button(member, 'Perbesar huruf').click()
  assert.ok(await size() > before)
  await checkWidth(member)
  assert.deepEqual(errors, [])
  console.log('Lulus uji foto QR dan Code 128, rak, pengambilan, pengembalian, pinjaman langsung dan pembaca.')
} finally {
  await browser?.close()
  server.close()
  db.close()
}
