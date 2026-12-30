import { production } from './production.ts'
process.umask(0o077)
const server = await production(process.env)
server.listen(Number(process.env.PORT || 8787), '127.0.0.1', () =>
  console.log('Simtronix is ready on loopback.'),
)
for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => server.close())
