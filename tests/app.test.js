import {test} from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {once} from 'node:events'
import {createApp} from '../server/index.js'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
Object.assign(process.env, {NODE_ENV:'test',HOST:'127.0.0.1',DEMO:'1'})
test('Tidak mengekspos isi buku, menolak perubahan lintas situs, stok dan sesi bertahan setelah restart',async t=>{
  const folder=mkdtempSync(join(tmpdir(),'maosku-test-'))
  const file=join(folder,'test.db')
  let db,server,base
  async function start(){
    db=new DatabaseSync(file)
    server=createApp(db).listen(0,'127.0.0.1')
    await once(server,'listening')
    base='http://127.0.0.1:'+server.address().port+'/api'
  }
  async function stop(){
    await new Promise(r=>server.close(r))
    db.close()
  }
  await start()
  t.after(async()=>{await stop();rmSync(folder,{recursive:true,force:true})})
  let cookie=''
  const get=async()=> (await fetch(base+'/state',{headers:{cookie}})).json()
  const post=(path,data,origin=new URL(base).origin)=>fetch(base+path,{method:'POST',body:JSON.stringify(data),headers:{cookie,origin,'Content-Type':'application/json'}})
  const initial=await get()
  assert.equal(initial.user,null)
  assert.ok(initial.books.some(b=>b.readable))
  assert.ok(initial.books.every(b=>!('content' in b)))
  assert.ok(initial.users.length===0)
  const creds={id:'anggota',password:'Maosku123!'}
  assert.equal((await post('/login',creds,'https://example.org')).status,403)
  const login=await post('/login',creds)
  assert.ok(login.ok)
  cookie=login.headers.get('set-cookie').split(';')[0]
  const book=initial.books.find(b=>b.copies.length)
  const res=await post('/reserve',{bookId:book.id,branchId:book.copies[0].branchId})
  assert.ok(res.ok)
  await stop()
  await start()
  const restored=await get()
  assert.equal(restored.loans.length,1)
  assert.equal(restored.loans[0].status,'reserved')
  assert.equal(restored.books.length,initial.books.length)
  assert.equal(restored.books.find(b=>b.id===book.id).copies.filter(c=>c.available).length,book.copies.length-1)
})
