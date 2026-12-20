import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { createServer } from 'node:http'
import { once } from 'node:events'
import {
  existsSync,
  readFileSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  copyFileSync,
} from 'node:fs'
import { extname } from 'node:path'
import { crc32 } from 'node:zlib'
import assert from 'node:assert/strict'
import { chromium, expect } from '@playwright/test'
const build = process.argv.includes('--build'),
  serve = process.argv.includes('--serve')
const zip = 'release/ECHO_ARMY_HTML5.zip'
mkdirSync('.tmp', { recursive: true })
const temp = mkdtempSync('.tmp/zip-'),
  game = temp + '/game'
mkdirSync(game)
const safe =
  /^(index\.html|mark\.svg|THIRD_PARTY_NOTICES\.txt|assets\/[a-zA-Z0-9_-]+\.(woff2?|css|js|svg))$/
function files(dir) {
  return readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((d) => !d.isDirectory())
    .map((d) => {
      assert(d.isFile())
      const name = (d.parentPath + '/' + d.name).replaceAll('\\', '/').slice(dir.length + 1)
      assert(safe.test(name), name)
      return name
    })
    .sort()
}
if (build) {
  mkdirSync('release', { recursive: true })
  execFileSync('tar.exe', ['-a', '-cf', temp + '/build.zip', '-C', 'dist', ...files('dist')])
  copyFileSync(temp + '/build.zip', zip)
}
const data = readFileSync(zip),
  end = data.length - 22
assert.equal(data.readUInt32LE(end), 0x06054b50)
const entries = new Map(),
  count = data.readUInt16LE(end + 10)
let pos = data.readUInt32LE(end + 16)
for (let i = 0; i < count; i++) {
  assert.equal(data.readUInt32LE(pos), 0x02014b50)
  const len = data.readUInt16LE(pos + 28),
    name = data.toString('utf8', pos + 46, pos + 46 + len)
  assert(
    safe.test(name) && ![...entries.keys()].some((k) => k.toLowerCase() === name.toLowerCase()),
    name,
  )
  const offset = data.readUInt32LE(pos + 42)
  assert.equal(data.readUInt32LE(offset), 0x04034b50)
  assert.equal(
    data.toString('utf8', offset + 30, offset + 30 + data.readUInt16LE(offset + 26)),
    name,
  )
  assert.equal(data.readUInt32LE(pos + 38) >>> 28, 8)
  entries.set(name, data.readUInt32LE(pos + 16))
  pos += 46 + len + data.readUInt16LE(pos + 30) + data.readUInt16LE(pos + 32)
}
assert.equal(pos, end)
execFileSync('tar.exe', ['-xf', zip, '-C', game])
assert.deepEqual(files(game), [...entries.keys()].sort())
for (const k of ['index.html', 'THIRD_PARTY_NOTICES.txt', 'mark.svg']) assert(entries.has(k))
let bytes = 0
for (const [name, crc] of entries) {
  const file = readFileSync(game + '/' + name)
  assert.equal(crc32(file), crc, name)
  assert(file.length > 0)
  bytes += file.length
  if (build) assert(file.equals(readFileSync('dist/' + name)))
  if (name.endsWith('.js'))
    assert(
      !/sourceMappingURL=|window\.measure|WEBGL_debug_renderer_info.*?\.tmp\/measure|localhost:5299|[A-Z]:\\\\Users\\\\/.test(
        file.toString(),
      ),
    )
  if (/\.(css|html)$/.test(name))
    for (const [, url] of file.toString().matchAll(/(?:src=|href=|url\()["']?([^"')\s]+)/g)) {
      if (url.startsWith('data:')) continue
      assert(entries.has((name.endsWith('.css') ? 'assets/' : '') + url.replace(/^\.\//, '')), url)
    }
}
console.log(count, bytes, data.length, createHash('sha256').update(data).digest('hex'), game)
const nested = '/preview/army/'
async function listen(fn, port = 0) {
  const s = createServer(fn).listen(port, '127.0.0.1')
  await once(s, 'listening')
  return [s, 'http://127.0.0.1:' + s.address().port]
}
const [server, url] = await listen(
  (req, res) => {
    const path = new URL(req.url, 'http://localhost').pathname
    const name = path.slice(path.startsWith(nested) ? nested.length : 1) || 'index.html'
    if (!entries.has(name)) {
      res.writeHead(404)
      res.end()
      return
    }
    const types = {
      '.js': 'text/javascript',
      '.css': 'text/css',
      '.woff': 'font/woff',
      '.woff2': 'font/woff2',
      '.svg': 'image/svg+xml',
      '.html': 'text/html; charset=utf-8',
    }
    res.writeHead(200, {
      'Content-Type': types[extname(name)] || 'text/plain',
      'Cache-Control': 'no-store',
    })
    res.end(readFileSync(game + '/' + name))
  },
  serve ? 5194 : 0,
)
console.log(url + '/')
if (!serve) {
  const [parent, host] = await listen((req, res) => {
    res.setHeader('Content-Type', 'text/html')
    res.end(
      '<button>outside</button><iframe style="display:block;border:0" width="800" height="450" src="' +
        url +
        nested +
        '"></iframe>',
    )
  })
  try {
    const channels = ['chrome']
    if (existsSync('C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'))
      channels.push('msedge')
    for (const channel of channels) {
      const b = await chromium.launch({ channel, args: ['--enable-unsafe-swiftshader'] })
      console.log(channel, b.version())
      try {
        await run(b, channel)
      } finally {
        await b.close()
      }
    }
  } finally {
    server.close()
    parent.close()
  }
  async function run(b, channel) {
    const errors = []
    const ctx = await b.newContext({ viewport: { width: 1280, height: 720 } })
    ctx.setDefaultTimeout(5000)
    ctx.on('request', (r) => {
      if (![url, host].includes(new URL(r.url()).origin)) errors.push(r.url())
    })
    ctx.on('requestfailed', (r) => errors.push(r.url()))
    ctx.on('response', (r) => {
      if (r.status() >= 400) errors.push(r.url())
    })
    ctx.on('page', (p) => {
      p.on('pageerror', (e) => errors.push(e.message))
      p.on('console', (m) => {
        if (m.type() === 'error') errors.push(m.text())
      })
    })
    let p = await ctx.newPage()
    const clock = async () => {
      await p.clock.install({ time: new Date('2025-02-01T00:00:00Z') })
      await p.clock.pauseAt(new Date('2025-02-01T00:01:00Z'))
    }
    await clock()
    const click = (id) => p.click(id),
      jump = (ms) => p.clock.fastForward(ms)
    const walk = async (key, ms) => {
      await p.keyboard.down(key)
      await jump(ms)
      await p.keyboard.up(key)
    }
    const shot = (name) => p.screenshot({ path: '.tmp/' + channel + name + '.png' })
    await p.goto(url + '/')
    await expect(p.locator('#start')).toBeEnabled()
    await p.reload()
    await expect(p.locator('html')).toHaveAttribute('lang', 'en')
    await expect(p.locator('#start')).toBeEnabled()
    for (const [width, height] of [
      [640, 360],
      [800, 450],
      [1024, 768],
      [1920, 1080],
      [1280, 720],
    ]) {
      await p.setViewportSize({ width, height })
      await jump(50)
      for (let i = 0; i < 2; i++) {
        await shot(width + '-' + i)
        for (const id of ['#lang', '#options', '#start', '#openArchive', '#lgLegion', '#chronos']) {
          await expect(p.locator(id)).toBeInViewport({ ratio: 0.95 })
          await p.locator(id).click({ trial: true })
        }
        await click('#lang')
      }
    }
    await click('#start')
    await walk('a', 1200)
    await walk('w', 1600)
    const box = await p.locator('.shield').boundingBox()
    await p.mouse.move(box.x + box.width / 2, box.y - 43)
    await jump(1200)
    await p.mouse.down()
    await jump(4000)
    await p.mouse.up()
    await jump(7600)
    await walk('d', 1200)
    await walk('w', 1600)
    await jump(3200)
    await expect(p.locator('#results tbody tr').last()).toContainText('5.80s')
    await expect(p.locator('#commitState')).toContainText('Saved')
    await click('[data-act=replay]')
    await p.keyboard.press('End')
    await expect(p.locator('#stamp')).toBeVisible()
    await p.keyboard.press('Escape')
    await click('[data-act=change]')
    await click('#lang')
    await expect(p.locator('#commitState')).toContainText('저장됨')
    await p.close()
    p = await ctx.newPage()
    await clock()
    await p.goto(url + nested)
    await expect(p.locator('#start')).toBeEnabled()
    await p.reload()
    await expect(p.locator('html')).toHaveAttribute('lang', 'ko')
    await click('#openArchive')
    await expect(p.locator('.record')).toHaveCount(1)
    await p.keyboard.press('Escape')
    await click('#lgLegion')
    await click('#lg50')
    await click('#lgTrain')
    await p.mouse.move(640, 230)
    await jump(5000)
    for (const rest of [3400, 6400]) {
      await p.mouse.down()
      await jump(1600)
      await p.mouse.up()
      await jump(rest)
    }
    await click('#lgApply')
    await click('#lgLaunch')
    await p.mouse.move(640, 185)
    await jump(7020)
    await shot('volley')
    await jump(2980)
    await p.mouse.down()
    await jump(800)
    await walk('d', 400)
    await jump(800)
    await p.mouse.up()
    await expect(p.locator('.lgResult')).toContainText('708 / 11.80s')
    await expect(p.locator('#commitState')).toContainText('저장됨')
    console.log('TWIN, replay, reopen, archive, LEGION 50 OK')
    await p.close()
    p = await ctx.newPage()
    await p.addInitScript(() => {
      IDBFactory.prototype.open = () => {
        throw new DOMException('Denied', 'SecurityError')
      }
    })
    await p.clock.resume()
    await p.goto(host)
    const frame = p.frameLocator('iframe')
    await expect(frame.locator('#commitState')).toContainText('Storage unavailable')
    await frame.locator('#start').click()
    assert.equal(await p.frames()[1].evaluate(() => window.echoDiagnostics().shots[0]), 0)
    await p.keyboard.down('w')
    await expect(frame.locator('#time strong')).not.toHaveText('15.00')
    await p.keyboard.up('w')
    await frame.locator('#audio').click()
    await frame.locator('#audio').click()
    await p.keyboard.press('t')
    await p.keyboard.press('t')
    await frame.locator('#world').click({ position: { x: 412, y: 155 } })
    await expect
      .poll(() => p.frames()[1].evaluate(() => window.echoDiagnostics().shots[0]))
      .toBeGreaterThan(0)
    await shot('embed')
    await p.keyboard.press('Escape')
    await expect(frame.locator('[data-act=resume]')).toBeVisible()
    await frame.locator('[data-act=resume]').click()
    await p.locator('button').click()
    await p.keyboard.up('w')
    await expect(frame.locator('[data-act=resume]')).toBeVisible()
    assert.deepEqual(errors, [])
    await ctx.close()
    console.log('iframe, blocked storage, Esc, blur, network and console OK')
    const error = await b.newPage()
    await error.addInitScript(() => {
      const get = HTMLCanvasElement.prototype.getContext
      HTMLCanvasElement.prototype.getContext = function (k, ...args) {
        return k === 'webgl2' ? null : get.call(this, k, ...args)
      }
    })
    await error.goto(url)
    await expect(error.locator('#launch button')).toBeVisible()
    await expect(error.locator('#launch')).toContainText('WebGL')
    await error.close()
    const silent = await b.newPage()
    await silent.addInitScript(() => {
      window.AudioContext = class {
        constructor() {
          throw Error('Audio disabled')
        }
      }
    })
    await silent.goto(url)
    await silent.click('#start')
    await expect(silent.locator('#time strong')).not.toHaveText('15.00')
    await silent.close()
    const missing = await b.newPage()
    await missing.route('**/assets/index-*.js', (route) => route.abort())
    await missing.goto(url)
    await expect(missing.locator('#launch button')).toBeVisible()
    await missing.close()
    console.log('failure UI OK')
  }
}
