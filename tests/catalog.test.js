import {test} from 'node:test'
import assert from 'node:assert/strict'
import {catalog} from '../src/catalog.js'
const books = [
  { id:'1', title:'Laut Bercerita', author:'Leila S. Chudori', category:'Novel', age:'dewasa', copies:[{available:false}], isbn:'978-602-42', popularity:7, createdAt:1 },
  { id:'2', title:'Kebun di Atap', author:'Dian Ayu',category:'Alam', age:'anak', readable:true, digitalAvailable:1, copies:[], popularity:2, createdAt:2,curated:1 },
  { id:'3', title:'Gema di Laut', author:'Ayu', category:'Novel', age:'dewasa', copies:[{available:true}], popularity:0,createdAt:3 }
]
const find = filters => catalog(books,filters).map(b=>b.id)
test('Menemukan judul dengan huruf tertukar, salah ketik, serta variasi ISBN',()=>{
  assert.deepEqual(find({q:'laut bercertia'}),['1'])
  assert.deepEqual(find({q:'LEILA cudori'}),['1'])
  assert.deepEqual(find({q:'97860242'}),['1'])
  assert.deepEqual(find({q:'kalkulus'}),[])
})
test('Menggabungkan filter stok, kategori, usia dan format',()=>{
  assert.deepEqual(find({format:'fisik',category:'Novel',available:true}),['3'])
  assert.deepEqual(find({format:'digital',age:'anak',available:true}),['2'])
  assert.deepEqual(find({format:'fisik',age:'anak'}),[])
})
test('Rak berdasarkan aktivitas dan pilihan pustakawan',()=>{
  assert.deepEqual(find({sort:'baru'}),['3','2','1'])
  assert.deepEqual(find({sort:'populer'}),['1','2','3'])
  assert.deepEqual(find({sort:'pilihan'}),['2'])
  assert.equal(find({agePreference:'anak'})[0],'2')
})
