import { zip, type ZipEntry } from './zip'

/** Célula: texto, número, vazio, data (AAAA-MM-DD) ou valor em reais com duas casas. */
export type Cell = string | number | null | undefined | { date: string } | { money: number }
export type SheetDef = { name: string; widths?: number[]; rows: Iterable<Cell[]> | AsyncIterable<Cell[]> }

const NS = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'
const RELNS = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
const PKGREL = 'http://schemas.openxmlformats.org/package/2006/relationships'
const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'

const esc = (s: string) => s.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
const col = (i: number) => {
  let s = ''
  for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s
  return s
}
/** Dias desde 30/12/1899 (o número de série de data do Excel). */
const serial = (iso: string) => (Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)) - Date.UTC(1899, 11, 30)) / 864e5

function cell(c: Cell, ref: string): string {
  if (c === null || c === undefined || c === '') return ''
  if (typeof c === 'string') return `<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${esc(c)}</t></is></c>`
  if (typeof c === 'number') return Number.isFinite(c) ? `<c r="${ref}"><v>${c}</v></c>` : ''
  if ('date' in c) return `<c r="${ref}" s="1"><v>${serial(c.date)}</v></c>`
  return `<c r="${ref}" s="2"><v>${c.money}</v></c>`
}

async function* sheetXml(def: SheetDef): AsyncGenerator<string> {
  let buf = `${HEAD}<worksheet xmlns="${NS}">`
  if (def.widths?.length) buf += '<cols>' + def.widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('') + '</cols>'
  buf += '<sheetData>'
  let r = 0
  for await (const row of def.rows) {
    r++
    buf += `<row r="${r}">` + row.map((c, i) => cell(c, col(i) + r)).join('') + '</row>'
    if (buf.length > 65536) { yield buf; buf = '' }
  }
  yield buf + '</sheetData></worksheet>'
}

const STYLES = `${HEAD}<styleSheet xmlns="${NS}"><numFmts count="1"><numFmt numFmtId="164" formatCode="dd/mm/yyyy"/></numFmts><fonts count="1"><font><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="3"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="4" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs></styleSheet>`

/**
 * Pasta de trabalho .xlsx em fluxo: as abas saem na ordem dada e as linhas são produzidas sob demanda
 * (uma aba pode alimentar a seguinte, como os totais que se acumulam enquanto a primeira é escrita).
 */
export function xlsxChunks(sheets: SheetDef[]): AsyncGenerator<Buffer> {
  const n = sheets.length
  const parts: ZipEntry[] = [
    { name: '[Content_Types].xml', chunks: [`${HEAD}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>`] },
    { name: '_rels/.rels', chunks: [`${HEAD}<Relationships xmlns="${PKGREL}"><Relationship Id="rId1" Type="${RELNS}/officeDocument" Target="xl/workbook.xml"/></Relationships>`] },
    { name: 'xl/workbook.xml', chunks: [`${HEAD}<workbook xmlns="${NS}" xmlns:r="${RELNS}"><sheets>${sheets.map((s, i) => `<sheet name="${esc(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`] },
    { name: 'xl/_rels/workbook.xml.rels', chunks: [`${HEAD}<Relationships xmlns="${PKGREL}">${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${RELNS}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${n + 1}" Type="${RELNS}/styles" Target="styles.xml"/></Relationships>`] },
    { name: 'xl/styles.xml', chunks: [STYLES] },
    ...sheets.map((s, i) => ({ name: `xl/worksheets/sheet${i + 1}.xml`, chunks: sheetXml(s) })),
  ]
  return zip(parts)
}
