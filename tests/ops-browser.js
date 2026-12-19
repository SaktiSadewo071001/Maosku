// Run with "node tests/ops-browser.js" after the production build.
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { DatabaseSync } from 'node:sqlite'
import { chromium } from 'playwright-core'
import { createApp } from '../server/index.js'

Object.assign(process.env, { HOST: '127.0.0.1', NODE_ENV: 'test', DEMO: '1' })
const db = new DatabaseSync(':memory:')
const server = createApp(db).listen(0, '127.0.0.1')
await once(server, 'listening')
const baseURL = 'http://127.0.0.1:' + server.address().port
let browser

try {
  browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' })
  const page = await browser.newPage({ baseURL, viewport: { width: 360, height: 760 } })
  page.setDefaultTimeout(5000)
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  page.on('dialog', dialog => dialog.accept())
  const button = name => page.getByRole('button', { name, exact: true }).first()
  const checkWidth = async () => {
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), page.url())
  }
  const login = async id => {
    const response = await page.request.post('/api/login', {
      data: { id, password: 'Maosku123!' }, headers: { Origin: baseURL }
    })
    assert.equal(response.status(), 200)
    await page.reload()
  }

  await page.goto('/#kegiatan')
  await login('anggota')
  await button('Daftar kegiatan').click()
  await button('Batalkan pendaftaran').waitFor()
  await checkWidth()
  await page.goto('/#usulan')
  await page.getByLabel('Judul buku', { exact: true }).fill('Dunia "Kecil"')
  await button('Kirim usulan').click()
  await page.getByText('Dunia "Kecil"', { exact: true }).waitFor()
  await login('admin')
  await page.goto('/#kelola')
  await button('Tambah judul').click()
  await page.getByLabel('Judul buku', { exact: true }).fill('Rintik Hujan')
  await page.getByLabel('Penulis', { exact: true }).fill('Dian')
  await page.getByLabel('Kategori', { exact: true }).fill('Sajak')
  await checkWidth()
  await button('Simpan judul').click()
  await page.getByText('Rintik Hujan', { exact: true }).first().waitFor()
  await page.addStyleTag({ content: 'html { font-size: 125% !important }' })
  for (const section of ['Stok opname', 'Kegiatan', 'Pengumuman', 'Cabang', 'Usulan', 'Kunjungan', 'Laporan', 'Impor & ekspor']) {
    await page.locator('.ops-menu').getByRole('button', { name: section, exact: true }).click()
    await checkWidth()
  }
  assert.deepEqual(errors, [])
  console.log('Lulus uji kegiatan, usulan, penambahan judul, dan tata letak panel petugas.')
} finally {
  await browser?.close()
  server.close()
  db.close()
}
