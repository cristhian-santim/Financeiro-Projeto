import { Readable } from 'node:stream'

/** Resposta HTTP que vai saindo à medida que o gerador produz (sem montar o arquivo na memória). */
export function streamResponse(chunks: AsyncIterable<Uint8Array | string> | Iterable<Uint8Array | string>, headers: Record<string, string>): Response {
  const body = Readable.toWeb(Readable.from(chunks, { objectMode: false })) as unknown as ReadableStream
  return new Response(body, { headers })
}
