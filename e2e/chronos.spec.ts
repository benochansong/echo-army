import { test, expect } from '@playwright/test'
for (const fail of [false, true])
  test(
    fail ? 'one arm recovers and fails' : 'two breaches, practice, Korean victory',
    async ({ page: p, context }) => {
      const errors: string[] = []
      p.on('pageerror', (e) => errors.push(e.message))
      p.on('console', (e) => {
        if (e.type() === 'error') errors.push(e.text())
      })
      const jump = (ms: number) => p.clock.fastForward(ms)
      const action = (name: string) => p.click('[data-act=' + name + ']')
      const capture = async (n: string) => {
        if (process.env.ECHO_SHOTS) await p.screenshot({ path: '.tmp/boss-' + n + '.png' })
      }
      const move = async (k: string, ms: number) => {
        await p.keyboard.down(k)
        await jump(ms)
        await p.keyboard.up(k)
      }
      async function burst(i: number, ms: number) {
        const strip = (await p.locator('#strip').boundingBox())!
        const u = (strip.y - 77) / 20.3,
          y = (strip.y + 73) / 2 + u * 0.87
        await p.mouse.move(640 + i * 6 * u, y - ((i ? 5.1 : 7.65) * u) / Math.SQRT2)
        await p.mouse.down()
        await jump(ms)
        await p.mouse.up()
      }
      await p.clock.install({ time: new Date('2025-01-01T00:00:00Z') })
      await p.clock.pauseAt(new Date('2025-01-01T00:01:00Z'))
      await p.goto('/')
      await p.click('#chronos')
      await capture('home')
      await p.click('#start')
      await capture('start')
      for (const i of [-1, 1]) {
        await move(i === -1 ? 'a' : 'd', 1200)
        await capture('warning')
        await jump(800)
        await burst(i, 800)
        await capture(i === -1 ? 'first' : 'open')
        if (fail) {
          await jump(3000)
          await expect(p.locator('.bossParts')).toContainText('Left arm 40')
          await jump(9800)
          for (let j = 0; j < 4; j++) await jump(15600)
          for (const [width, height] of [
            [1280, 720],
            [1920, 1080],
            [1024, 768],
          ]) {
            await p.setViewportSize({ width, height })
            await expect(p.locator('#training')).toBeVisible()
            const time = await p.locator('#time').boundingBox(),
              hp = await p.locator('#training').boundingBox(),
              core = await p.locator('#core').boundingBox()
            expect(time!.x + time!.width).toBeLessThan(hp!.x)
            expect(hp!.x + hp!.width).toBeLessThan(core!.x)
            await expect(p.locator('.bossParts')).toBeInViewport({ ratio: 1 })
            const strip = (await p.locator('#strip').boundingBox())!
            for (const label of await p.locator('.compass').all()) {
              const box = (await label.boundingBox())!
              expect(box.y + box.height).toBeLessThan(strip.y)
            }
          }
          await jump(1800)
          await capture('six')
          await jump(13200)
          await expect(p.locator('h2')).toHaveText('Mission failed')
          await action('restart')
          await expect(p.locator('#counts')).toContainText('01')
          expect(errors).toEqual([])
          return
        }
        await jump(3200)
        await burst(i, 800)
        await jump(8800)
      }
      await jump(2800)
      const client = await context.newCDPSession(p)
      await client.send('Emulation.setFocusEmulationEnabled', { enabled: false })
      const second = await context.newPage()
      await second.bringToFront()
      await expect(p.locator('h2')).toHaveText('Mission paused')
      await p.bringToFront()
      await second.close()
      await action('inspect')
      await p.click('[data-row="1"]')
      await capture('inspect')
      await action('edit')
      await jump(18000)
      await capture('compare')
      await expect(p.locator('#metrics')).toContainText('2.60s')
      await action('cancel')
      await action('back')
      await p.click('#lang')
      await action('resume')
      await burst(0, 1200)
      await capture('repair')
      await jump(2800)
      await burst(0, 1200)
      await expect(p.locator('#skip')).toContainText('건너뛰기')
      await capture('end')
      await jump(900)
      await capture('split')
      await jump(360)
      await capture('wave')
      await jump(1200)
      await expect(p.locator('h2')).toHaveText('임무 성공', { timeout: 2500 })
      await expect(p.locator('.stats')).toContainText('7.80s')
      await expect(p.locator('#training')).toContainText('100')
      await capture('won')
      await action('replay')
      await capture('replay')
      await p.selectOption('#events', '396')
      await p.selectOption('#subject', '2')
      await expect(p.locator('#stamp')).toContainText('6.60s')
      await capture('follow')
      await p.keyboard.press('i')
      await p.keyboard.press('End')
      await p.keyboard.press('o')
      await p.click('#repeatFilm')
      await p.keyboard.press('Space')
      await jump(1350)
      await p.keyboard.press('Space')
      await expect(p.locator('#filmTime')).toHaveValue('404')
      await p.click('#repeatFilm')
      await p.keyboard.press('4')
      await move('w', 300)
      await p.selectOption('#format', '1')
      await p.keyboard.press('h')
      await capture('portrait')
      await p.keyboard.press('Escape')
      await p.click('#lang')
      await p.click('#audio')
      await p.setViewportSize({ width: 1024, height: 768 })
      await p.selectOption('#format', '2')
      await p.keyboard.press('1')
      await p.keyboard.press('Home')
      await p.keyboard.press('Space')
      const away = await context.newPage()
      await away.bringToFront()
      await expect(p.locator('#playFilm')).toContainText('Play')
      await p.bringToFront()
      await away.close()
      await p.keyboard.press('Space')
      await jump(8450)
      await capture('finale')
      await p.click('#skipFilm')
      await p.keyboard.press('Escape')
      await expect(p.locator('.stats')).toContainText('7.80s')
      await p.setViewportSize({ width: 1920, height: 1080 })
      const resources = () =>
        p.evaluate(() => {
          const { geometry, textures, voices, tick, shots, zoom } = (
            window as unknown as {
              echoDiagnostics: () => {
                geometry: number
                textures: number
                voices: number
                tick: number
                shots: number[]
                zoom: number
              }
            }
          ).echoDiagnostics()
          return { geometry, textures, voices, tick, shots, zoom }
        })
      const baseline = await resources()
      for (let n = 0; n < 10; n++) {
        await action('replay')
        await p.keyboard.press('End')
        await expect(p.locator('#stamp')).toContainText('7.80s')
        await p.keyboard.press('Escape')
        expect(await resources()).toEqual(baseline)
      }
      await p.setViewportSize({ width: 1280, height: 720 })
      await action('restart')
      await expect(p.locator('#counts')).toContainText('01')
      await burst(0, 100)
      expect((await resources()).shots).toEqual([1])
      expect(errors).toEqual([])
    },
  )
