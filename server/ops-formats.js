// Preserve quoted commas and newlines. A quoted spreadsheet formula can still run.
function cell(value) {
  const text = String(value ?? '')
  const prefix = /^\s*[=+@\-]|^[\t\r\n]/.test(text) ? "'" : ''
  return '"' + prefix + text.replaceAll('"', '""') + '"'
}

export function csvText(rows) {
  return rows.map(row => row.map(cell).join(',')).join('\r\n') + '\r\n'
}

// SLiMS 9 bibliography order, including blank columns for untracked metadata.
export const slimsFields = [
  'title', 'gmd_name', 'edition', 'isbn_issn', 'publisher_name', 'publish_year',
  'collation', 'series_title', 'call_number', 'language_name', 'place_name', 'classification',
  'notes', 'image', 'sor', 'authors', 'topics', 'item_code'
]

export function slimsCsv(books) {
  return csvText([slimsFields, ...books.map(b => [
    b.title, 'Text', '', b.isbn, '', '', '', '', '', '', '', '',
    b.description, '', b.author, `<${b.author}>`, `<${b.category}>`, b.codes
  ])])
}

function xml(value) {
  return String(value ?? '').toWellFormed()
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '')
    .replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
}

const declaration = '<?xml version="1.0" encoding="UTF-8"?>\n'

export function dcXml(books) {
  const records = books.map(book => {
    const fields = [
      ['identifier', book.id], ['identifier', book.isbn], ['title', book.title],
      ['creator', book.author], ['subject', book.category], ['description', book.description],
      ['type', 'Text'], ['source', book.source], ['rights', book.license]
    ]
    return '<oai_dc:dc>' + fields.filter(([, value]) => value)
      .map(([key, value]) => `<dc:${key}>${xml(value)}</dc:${key}>`).join('') + '</oai_dc:dc>'
  })
  return declaration +
    '<collection xmlns:oai_dc="http://www.openarchives.org/OAI/2.0/oai_dc/" xmlns:dc="http://purl.org/dc/elements/1.1/">\n' +
    records.join('\n') + '\n</collection>'
}

export function marcXml(books) {
  const records = books.map(book => {
    const fields = [
      ['020', ' ', ' ', book.isbn], ['100', '0', ' ', book.author],
      ['245', book.author ? '1' : '0', '0', book.title], ['520', ' ', ' ', book.description],
      ['540', ' ', ' ', book.license], ['650', ' ', '4', book.category]
    ]
    return '<record><leader>00000nam a22000007u 4500</leader>' +
      `<controlfield tag="001">${xml(book.id)}</controlfield>` +
      fields.filter(([, , , value]) => value).map(([tag, i1, i2, value]) =>
        `<datafield tag="${tag}" ind1="${i1}" ind2="${i2}"><subfield code="a">${xml(value)}</subfield></datafield>`
      ).join('') + '</record>'
  })
  return declaration + '<collection xmlns="http://www.loc.gov/MARC21/slim">\n' +
    records.join('\n') + '\n</collection>'
}
