import express from 'express'
import { DatabaseSync } from 'node:sqlite'
import { existsSync, mkdirSync, readdirSync } from 'node:fs'
import { join, resolve, dirname } from 'node:path'
import { setupAuth, authState } from './auth.js'
import { setupOps, opsState } from './ops.js'
import { setupLoans, expireLoans, loanState } from './loans.js'
import { seed } from './seed.js'

const dist = join(import.meta.dirname, '..', 'dist')

export function createApp(db) {
  db.exec('PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL;')
  const app = express()
  app.disable('x-powered-by')
  app.use((req,res,next) => {
    res.set({'X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','X-Frame-Options':'DENY'})
    next()
  })
  const router = express.Router()
  router.use((req,res,next) => {
    res.set('Cache-Control','private, no-store')
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      const origin = req.get('origin')
      const allowed = process.env.PUBLIC_ORIGIN || req.protocol + '://' + req.get('host')
      if ((origin && origin !== allowed) || req.get('sec-fetch-site') === 'cross-site') {
        return res.status(403).json({error:'Permintaan dari situs lain ditolak.'})
      }
      if (!req.is('application/json')) return res.status(415).json({error:'Gunakan format JSON.'})
    }
    next()
  })
  router.use(express.json({ limit:'2mb' }))
  setupAuth(router, db)
  router.use((req,res,next) => { expireLoans(db); next() })
  setupOps(router, db)
  setupLoans(router, db)
  if (authState(db,null).demo) seed(db)
  router.get('/state', (req,res) => {
    const user = req.user
    res.json({...authState(db,user), ...loanState(db,user), ...opsState(db,user)})
  })
  router.use((req,res) => res.status(404).json({error:'Layanan tidak ditemukan.'}))
  router.use((err,req,res,next) => {
    if (!err.status || err.status >= 500) console.error(err.message)
    const message = err.type === 'entity.too.large' ? 'Data terlalu besar.' :
      err.type === 'entity.parse.failed' ? 'Format data tidak valid.' :
      err.status < 500 ? err.message : 'Terjadi kesalahan di server. Silakan coba lagi.'
    res.status(err.status || 500).json({error:message})
  })
  app.use('/api',router)
  app.get('/shell.json', (req,res) => {
    const assets = readdirSync(join(dist,'assets')).filter(f => /\.(js|css|woff2)$/.test(f))
    res.set('Cache-Control','no-cache').json(assets.map(f=>'/assets/'+f))
  })
  app.use(express.static(dist))
  return app
}

if (import.meta.main) {
  const host = process.env.HOST || '127.0.0.1'
  const port = Number(process.env.PORT || 5173)
  const file = resolve(process.env.DB_PATH || 'data/maosku.sqlite')
  if (!existsSync(join(dist,'index.html'))) throw Error('Jalankan npm run build terlebih dahulu.')
  mkdirSync(dirname(file), {recursive:true})
  const db = new DatabaseSync(file)
  const app = createApp(db)
  if (!db.prepare("SELECT 1 FROM users WHERE role = 'superadmin' AND active = 1").get())
    throw Error('Atur SUPERADMIN_PASSWORD untuk memulai basis data baru.')
  app.listen(port,host,()=>console.log('Maosku berjalan di http://' + host + ':' + port))
}
