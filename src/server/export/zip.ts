import { pipeline, Readable } from 'node:stream'
import zlib from 'node:zlib'

export type ZipEntry = { name: string; chunks: Iterable<string | Uint8Array> | AsyncIterable<string | Uint8Array> }

const DOS_DATE = (1 << 5) | 1 // 01/01/1980: arquivo reproduzível
const u16 = (n: number) => { const b = Buffer.alloc(2); b.writeUInt16LE(n); return b }
const u32 = (n: number) => { const b = Buffer.alloc(4); b.writeUInt32LE(n >>> 0); return b }

/**
 * ZIP em fluxo (deflate): cada entrada é comprimida à medida que `chunks` produz, com o CRC e os tamanhos
 * no "data descriptor" depois dos dados, então nada precisa caber na memória. Sem ZIP64 (cada arquivo < 4 GB).
 */
export async function* zip(entries: Iterable<ZipEntry>): AsyncGenerator<Buffer> {
  const central: Buffer[] = []
  let pos = 0
  const out = (b: Buffer) => { pos += b.length; return b }
  for (const e of entries) {
    const name = Buffer.from(e.name, 'utf8')
    const offset = pos
    // versão 2.0, bit 3 (tamanhos depois dos dados) e bit 11 (nome em UTF-8), método 8 (deflate)
    yield out(Buffer.concat([u32(0x04034b50), u16(20), u16(0x0808), u16(8), u16(0), u16(DOS_DATE), u32(0), u32(0), u32(0), u16(name.length), u16(0), name]))
    let crc = 0, usize = 0, csize = 0
    async function* tap() {
      for await (const c of e.chunks) {
        const b = typeof c === 'string' ? Buffer.from(c, 'utf8') : Buffer.from(c.buffer, c.byteOffset, c.byteLength)
        crc = zlib.crc32(b, crc)
        usize += b.length
        yield b
      }
    }
    const def = zlib.createDeflateRaw()
    pipeline(Readable.from(tap(), { objectMode: false }), def, () => {})
    for await (const c of def) {
      csize += c.length
      yield out(c as Buffer)
    }
    yield out(Buffer.concat([u32(0x08074b50), u32(crc), u32(csize), u32(usize)]))
    central.push(Buffer.concat([u32(0x02014b50), u16(20), u16(20), u16(0x0808), u16(8), u16(0), u16(DOS_DATE), u32(crc), u32(csize), u32(usize), u16(name.length), u16(0), u16(0), u16(0), u16(0), u32(0), u32(offset), name]))
  }
  const cdOffset = pos
  for (const c of central) yield out(c)
  const cdSize = pos - cdOffset
  yield out(Buffer.concat([u32(0x06054b50), u16(0), u16(0), u16(central.length), u16(central.length), u32(cdSize), u32(cdOffset), u16(0)]))
}
