import { createServer } from 'vite'

export default async function setup() {
  const server = await createServer({ server: { port: 5299, host: '127.0.0.1', strictPort: true } })
  await server.listen()
  return async () => {
    await server.close()
  }
}
