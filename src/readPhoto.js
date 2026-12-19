import { prepareZXingModule, readBarcodes } from 'zxing-wasm/reader'
import readerURL from 'zxing-wasm/reader/zxing_reader.wasm?url'

// The decoder is served by Maosku. Photo data stays in memory on this device.
prepareZXingModule({ overrides: { locateFile: () => readerURL } })

async function pixels(file) {
  const url = URL.createObjectURL(file)
  try {
    const image = new Image()
    image.src = url
    await image.decode()
    // Bound the working buffer for high resolution phone cameras.
    const scale = Math.min(1, 1920 / Math.max(image.naturalWidth, image.naturalHeight))
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale))
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale))
    const context = canvas.getContext('2d')
    context.fillStyle = '#fff'
    context.fillRect(0, 0, canvas.width, canvas.height)
    context.drawImage(image, 0, 0, canvas.width, canvas.height)
    return context.getImageData(0, 0, canvas.width, canvas.height)
  } finally {
    URL.revokeObjectURL(url)
  }
}

export async function readPhoto(file) {
  const results = await readBarcodes(await pixels(file), {
    formats: ['QRCode', 'AllLinear'],
    tryHarder: true, tryRotate: true, tryInvert: true, maxNumberOfSymbols: 3
  })
  const codes = [...new Set(results.map(r => r.text.trim()).filter(Boolean))]
  if (!codes.length) return { error: 'Kode tidak terbaca. Foto lebih dekat, tanpa pantulan cahaya.' }
  if (codes.length > 1) return { error: 'Ada beberapa kode. Foto satu kode saja.' }
  const [text] = codes
  if (text.length > 100 || /[\u0000-\u001f\u007f]|^https?:\/\//i.test(text)) {
    return { error: 'Kode tidak sesuai. Gunakan kode anggota, reservasi, atau eksemplar.' }
  }
  return { text }
}
