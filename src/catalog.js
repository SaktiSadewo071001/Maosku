const normalize = value => String(value || '').toLocaleLowerCase('id-ID')
  .normalize('NFD').replace(/\p{M}/gu, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim()

// Satu huruf hilang, berlebih, diganti, atau dua huruf bersebelahan tertukar.
function near(word, candidate) {
  if (word.length < 4 || Math.abs(word.length - candidate.length) > 1) return false
  let i = 0
  while (i < word.length && word[i] === candidate[i]) i++
  if (word.length !== candidate.length) {
    const [longer, shorter] = word.length > candidate.length ? [word, candidate] : [candidate, word]
    return longer.slice(i + 1) === shorter.slice(i)
  }
  return word.slice(i + 1) === candidate.slice(i + 1) ||
    (word[i] === candidate[i + 1] && word[i + 1] === candidate[i] &&
      word.slice(i + 2) === candidate.slice(i + 2))
}

function matches(book, terms) {
  if (!terms.length) return true
  const text = normalize([book.title, book.author, book.category, book.isbn, book.isbn?.replace(/\D/g, '')].join(' '))
  const words = text.split(' ')
  return terms.every(term => text.includes(term) || words.some(word => near(term, word)))
}

export function catalog(books, {q, age, agePreference, format, category, sort, available} = {}) {
  const terms = normalize(q).split(' ').filter(Boolean)
  const results = books.filter(book => {
    if (category && book.category !== category || age && book.age !== age) return false
    if (sort === 'pilihan' && !book.curated) return false
    const digital = book.readable && (!available || book.digitalAvailable > 0)
    const physical = book.copies.some(c => !available || c.available)
    if ((format === 'digital' && !digital) || (format === 'fisik' && !physical)) return false
    if (available && !digital && !physical) return false
    return matches(book, terms)
  })
  if (sort === 'baru') return results.sort((a,b) => b.createdAt-a.createdAt)
  if (sort === 'populer') return results.sort((a,b) => b.popularity-a.popularity)
  if (sort === 'judul') return results.sort((a,b) => a.title.localeCompare(b.title,'id'))
  if (agePreference) return results.sort((a,b) => Number(b.age === agePreference)-Number(a.age === agePreference))
  return results
}
