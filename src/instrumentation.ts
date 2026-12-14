// Roda uma vez quando o servidor Next sobe (não no build).
export async function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs') (await import('./instrumentation-node')).startBackups()
}
