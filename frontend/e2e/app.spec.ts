import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'

const PAGES = ['catch', 'sea', 'boat', 'shore', 'cost', 'limits']
const slow = { timeout: 60_000 }
const open = async (page: Page, p: string) => { await page.goto(`./#/${p}`); await expect(page.getByRole('heading', { level: 1 })).toBeVisible() }
const total = async (page: Page) => Number(await page.getByTestId('total').getByRole('cell').first().textContent())

test('the network reads a whole haul in the browser and sends it to shore', async ({ page }) => {
  test.setTimeout(400_000)
  await open(page, 'catch')
  await expect(page.getByTestId('speed')).toBeVisible(slow)
  await page.getByRole('button', { name: 'Run the belt' }).click()
  await expect(page.getByRole('button', { name: 'Run it again' })).toBeVisible({ timeout: 350_000 })
  const n = await total(page)
  expect(Math.abs(n - 94)).toBeLessThanOrEqual(6)
  await page.getByRole('link', { name: 'Send this haul to shore' }).click()
  await expect(page.getByText('Your last run')).toBeVisible()
  await expect(page.getByText('Signature right')).toHaveCount(3, slow)
})

test('pausing keeps the count, and going on adds to it', async ({ page }) => {
  await open(page, 'catch')
  await page.getByRole('button', { name: 'Run the belt' }).click()
  await expect.poll(() => total(page), { timeout: 100_000 }).toBeGreaterThan(5)
  await page.getByRole('button', { name: 'Pause' }).click()
  await expect(page.getByRole('button', { name: 'Go on' })).toBeVisible(slow)
  const n = await total(page)
  await page.getByRole('button', { name: 'Go on' }).click()
  await expect.poll(() => total(page), { timeout: 60_000 }).toBeGreaterThan(n)
  await page.getByRole('button', { name: 'Pause' }).click()
  await page.getByRole('button', { name: 'Start over' }).click()
  await expect.poll(() => total(page)).toBeLessThan(n + 1)
})

test('heavy salt is noticed as a poor picture', async ({ page }) => {
  await open(page, 'catch')
  await expect(page.getByTestId('speed')).toBeVisible(slow)
  await expect(page.getByText(/Poor picture/)).toBeHidden()
  await page.getByRole('slider', { name: 'Dried salt' }).fill('1')
  await expect(page.getByText(/Poor picture/)).toBeVisible(slow)
})

test('a file that is not a picture is refused, and a real one is read', async ({ page, request, baseURL }) => {
  await open(page, 'catch')
  await expect(page.getByTestId('speed')).toBeVisible(slow)
  await page.getByLabel('Choose a picture').setInputFiles({ name: 'a.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('hello') })
  await expect(page.getByRole('alert')).toContainText('not a picture')
  const jpg = await (await request.get(`${baseURL}api/frame/spread?travel=2400`)).body()
  await page.getByLabel('Choose a picture').setInputFiles({ name: 'b.jpg', mimeType: 'image/jpeg', buffer: jpg })
  await expect(page.getByText(/fish found in/)).toBeVisible(slow)
  await page.getByRole('button', { name: 'Check on the server' }).click()
  await expect(page.getByText(/The server found \d+/)).toBeVisible(slow)
})

test('a changed byte is refused and a lost message is noticed', async ({ page }) => {
  await open(page, 'shore')
  await expect(page.getByText('Signature right')).toHaveCount(3, slow)
  await page.getByRole('button', { name: /, byte 40,/ }).click()
  await expect(page.getByText('Refused')).toBeVisible()
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(page.getByText('Signature right')).toHaveCount(3)
  await page.getByRole('button', { name: 'Lose message 2' }).click()
  await expect(page.getByText('1 message missing before this one')).toBeVisible()
})

test('the visitor can time both networks', async ({ page }) => {
  await open(page, 'boat')
  await page.getByRole('button', { name: 'Start timing' }).click()
  await expect(page.getByText(/Middle value of ten pictures/)).toBeVisible({ timeout: 120_000 })
})

test('the business case can say no', async ({ page }) => {
  await open(page, 'cost')
  await expect(page.getByText(/it saves £/)).toBeVisible()
  await page.getByLabel('Share that people still check').fill('20')
  await expect(page.getByText(/never becomes cheaper/)).toBeVisible()
  await page.getByRole('button', { name: 'Back to the first numbers' }).click()
  await expect(page.getByText(/it saves £/)).toBeVisible()
})

for (const p of PAGES) test(`${p}: no accessibility faults, and it fits a phone`, async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  await open(page, p)
  await page.waitForTimeout(p === 'catch' ? 6000 : 2500)
  const r = await new AxeBuilder({ page }).analyze()
  expect(r.violations.map((v) => `${v.id}: ${v.nodes[0].html}`)).toEqual([])
  await page.setViewportSize({ width: 390, height: 844 })
  await page.waitForTimeout(500)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
  expect(errors).toEqual([])
})
