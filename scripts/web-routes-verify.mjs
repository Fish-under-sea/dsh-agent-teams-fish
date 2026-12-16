#!/usr/bin/env node
/** Exercise raw plugin routes through the installed host's browser-auth service. */
import assert from 'node:assert/strict'
import { request } from 'node:http'
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'
import { Context } from '@deepseek-ai/cordis'
import { authenticatedWebRoutes, readJsonRequest, RequestBodyError } from '../lib/web-routes.js'

const require = createRequire(import.meta.url)
const requireDsh = createRequire(require.resolve('@deepseek-ai/dsh/package.json'))
const requireWebApp = createRequire(requireDsh.resolve('@deepseek-ai/dsh-web-app/package.json'))
const webServerModule = await import(pathToFileURL(requireWebApp.resolve('@deepseek-ai/dsh-host-webserver')).href)
const connectionModule = await import(pathToFileURL(requireWebApp.resolve('@deepseek-ai/dsh-client-connection')).href)
const authTokenModule = await import(pathToFileURL(requireWebApp.resolve('@deepseek-ai/dsh-host-authentication-token')).href)

const ctx = new Context()
const credentialRecords = new Map()
ctx.provide('credentials', {
  async modifyRecord(key, update) {
    const next = await update(credentialRecords.get(key))
    if (next === undefined) credentialRecords.delete(key)
    else credentialRecords.set(key, next)
    return next
  },
})

let gate
let calls = 0
let registrations = 0
const paths = ['/plugins/dsh-agent-teams/state', '/plugins/dsh-agent-teams/plan']
const registeredRoutes = new Map()

const routePlugin = {
  name: 'agent-teams-auth-test',
  inject: ['webServer'],
  apply(owner) {
    const hostProxy = {
      register(route) {
        const inner = owner.webServer.register(route)
        registeredRoutes.set(route.path, route)
        registrations += 1
        return () => {
          registeredRoutes.delete(route.path)
          inner()
        }
      },
    }
    const protectedRoutes = authenticatedWebRoutes(hostProxy, () => gate)
    for (const path of paths) {
      owner.effect(() => protectedRoutes.register({
        kind: 'exact', path,
        async handler(req, res) {
          if (req.method === 'POST') {
            try {
              await readJsonRequest(req, 64)
            } catch (error) {
              res.writeHead(error instanceof RequestBodyError ? error.status : 500)
              res.end()
              return
            }
          }
          calls += 1
          res.writeHead(200, { 'content-type': 'application/json' })
          res.end(JSON.stringify({ ok: true }))
        },
      }))
    }
  },
}

try {
  const wsFiber = ctx.plugin(webServerModule.WebServer, { host: '127.0.0.1', port: 0 })
  await wsFiber.await()
  const connFiber = ctx.plugin(connectionModule, {})
  await connFiber.await()
  const authFiber = ctx.plugin(authTokenModule, { logoutRealm: 'web-routes-verify' })
  await authFiber.await()
  gate = ctx.connection
  const base = `http://127.0.0.1:${ctx.webServer.port}`
  const fiber = ctx.plugin(routePlugin)
  await fiber.await()

  for (const path of paths) {
    const response = await fetch(base + path, { method: path.endsWith('/plan') ? 'POST' : 'GET' })
    assert.equal(response.status, 401)
  }
  assert.equal(calls, 0, 'unauthenticated requests must not read or mutate team state')

  const entries = []
  ctx.emit(ctx.webServer, 'webserver/entry-url', base, entries)
  const entryUrl = entries.find(entry => typeof entry?.url === 'string')?.url
  assert(entryUrl, 'real host authentication provider must supply signed entry URL')
  const exchange = await fetch(entryUrl, { redirect: 'manual' })
  assert.equal(exchange.status, 303)
  const cookie = exchange.headers.getSetCookie().map(value => value.split(';')[0]).join('; ')
  assert(cookie, 'real Connection must issue a browser cookie')
  for (const path of paths) {
    const response = await fetch(base + path, {
      method: path.endsWith('/plan') ? 'POST' : 'GET', headers: { cookie, origin: base },
    })
    assert.equal(response.status, 200)
    assert.deepEqual(await response.json(), { ok: true })
  }
  assert.equal(calls, 2)
  const unauthenticatedUpload = await fetch(base + paths[1], { method: 'POST', body: 'x'.repeat(65) })
  assert.equal(unauthenticatedUpload.status, 401, 'authentication runs before parsing request bodies')
  await unauthenticatedUpload.arrayBuffer()
  const oversized = await fetch(base + paths[1], {
    method: 'POST', headers: { cookie, origin: base }, body: 'x'.repeat(65),
  })
  assert.equal(oversized.status, 413, 'authorized oversized requests fail before mutating team state')
  await oversized.arrayBuffer()
  assert.equal(calls, 2)
  for (const headers of [
    { cookie, origin: 'https://untrusted.invalid' },
    { cookie, 'sec-fetch-site': 'cross-site' },
    { cookie, host: 'untrusted.invalid' },
  ]) {
    const status = await new Promise((resolve, reject) => {
      const req = request(base + paths[1], { method: 'POST', headers }, response => {
        response.resume()
        response.on('end', () => resolve(response.statusCode))
      })
      req.on('error', reject)
      req.end()
    })
    assert.equal(status, 403, `reject ${Object.keys(headers).filter(key => key !== 'cookie').join(', ')}`)
  }
  assert.equal(calls, 2, 'rejected origins must not enter the mutation handler')

  gate = undefined
  const directRoute = registeredRoutes.get(paths[0])
  let directStatus = 0
  await directRoute.handler(
    { headers: { host: `127.0.0.1:${ctx.webServer.port}` }, socket: { remoteAddress: '127.0.0.1' } },
    { writeHead(code) { directStatus = code }, end() {} },
  )
  assert.equal(directStatus, 503, 'missing Connection without upstream peer must fail closed')
  assert.equal(calls, 2)

  await fiber.dispose()
  assert(paths.every(path => !registeredRoutes.has(path)), 'unload removes every owned route')
  gate = ctx.connection
  const reloaded = ctx.plugin(routePlugin)
  await reloaded.await()
  assert(paths.every(path => registeredRoutes.has(path)), 'reload restores registrations')
  assert.equal(registrations, 4)
  await reloaded.dispose()
  console.log('PASS Web routes: real host authentication, bounded bodies, trusted origins, fail-closed startup, disposal and reload')
} finally {
  await ctx.fiber.dispose()
}
