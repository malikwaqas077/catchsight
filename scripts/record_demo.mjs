// Record the captioned walkthrough from the running app (Playwright stills joined with ffmpeg).
// Run from frontend/: PW_CHROME=/usr/bin/google-chrome node ../scripts/record_demo.mjs <base-url> <out.mp4>
import { execFileSync } from 'node:child_process'
import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join, resolve } from 'node:path'
const { chromium } = createRequire(process.cwd() + '/')('@playwright/test')

const base = process.argv[2] ?? 'http://127.0.0.1:8521/catchsight/'
const out = resolve(process.argv[3] ?? 'CatchSight_Demo_Waqas_Ahmad.mp4')
const tmp = join(dirname(out), '_video_tmp')
rmSync(tmp, { recursive: true, force: true })
mkdirSync(tmp, { recursive: true })

const CAP = `([kind, title, sub]) => {
  let el = document.getElementById('cr-cap');
  if (!el) { el = document.createElement('div'); el.id = 'cr-cap'; document.body.appendChild(el); }
  if (kind === 'none') { el.style.display = 'none'; return; }
  if (kind === 'card') {
    el.style.cssText = 'display:flex;position:fixed;inset:0;z-index:99999;background:linear-gradient(135deg,#0b3b4a,#0c4c5b 60%,#0e6172);color:#fff;flex-direction:column;align-items:center;justify-content:center;text-align:center;padding:60px;font-family:Inter Variable,Inter,sans-serif';
    el.innerHTML = '<div style="font-family:Archivo Variable,sans-serif;font-size:56px;font-weight:700;margin-bottom:22px">' + title + '</div><div style="font-size:25px;line-height:1.5;max-width:1150px;opacity:.94">' + sub + '</div>';
  } else {
    el.style.cssText = 'display:block;position:fixed;left:50%;bottom:22px;transform:translateX(-50%);z-index:99999;width:1180px;background:rgba(9,40,51,.96);color:#fff;padding:16px 26px;border-radius:14px;font-family:Inter Variable,Inter,sans-serif;box-shadow:0 10px 30px rgba(0,0,0,.35)';
    el.innerHTML = '<div style="font-size:17px;font-weight:600;color:#ffc56e;margin-bottom:6px">' + title + '</div><div style="font-size:21px;line-height:1.45">' + sub + '</div>';
  }
}`

const browser = await chromium.launch({ executablePath: process.env.PW_CHROME, args: ['--lang=en-GB', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'], env: { ...process.env, LANGUAGE: 'en_GB', LANG: 'en_GB.UTF-8' } })
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1.5, locale: 'en-GB' })
const frames = []
async function snap(kind, title, sub, hold) {
  await page.evaluate(`(${CAP})(${JSON.stringify([kind, title, sub])})`)
  await page.waitForTimeout(500)
  const p = join(tmp, `f${String(frames.length).padStart(3, '0')}.png`)
  await page.screenshot({ path: p })
  await page.evaluate(`(${CAP})(["none"])`)
  frames.push([p, hold])
}
const scrollTo = async (y) => { await page.evaluate((v) => window.scrollTo(0, v), y); await page.waitForTimeout(700) }

const see = async (loc, y = 90) => { await loc.evaluate((e, o) => window.scrollTo(0, e.getBoundingClientRect().top + window.scrollY - o), y); await page.waitForTimeout(700) }

const go = async (hash) => { await page.goto(base + hash); await page.waitForTimeout(900); await page.evaluate(() => window.scrollTo(0, 0)) }
const slide = (name, v) => page.getByRole('slider', { name }).fill(String(v))
const info = await (await page.request.get(base + 'api/info')).json(), R = info.results
const near = R.test.int8, weather = (rows) => { const p = rows.filter((x) => x.strength === 1 && x.effect !== 'glare'); return Math.round(p.reduce((a, x) => a + x.found, 0) / p.length) }
const ready = () => page.getByTestId('speed').waitFor({ timeout: 60000 })
/** Film the running belt. It pauses for each still, so the film runs at an even speed whatever this computer does. */
async function belt(title, sub, pictures) {
  await page.evaluate(`(${CAP})(${JSON.stringify(['bar', title, sub])})`)
  for (let i = 0; i < pictures; i++) {
    const go = page.getByRole('button', { name: /^(Run the belt|Go on)$/ })
    if (!(await go.count())) break
    await go.click(); await page.waitForTimeout(30)
    const stop = page.getByRole('button', { name: 'Pause' }); if (await stop.count()) await stop.click().catch(() => {})
    await page.getByRole('button', { name: /^(Go on|Run it again)$/ }).waitFor({ timeout: 60000 })
    const p = join(tmp, `f${String(frames.length).padStart(3, '0')}.png`)
    await page.screenshot({ path: p }); frames.push([p, 0.36])
  }
  await page.evaluate(`(${CAP})(["none"])`)
}

await go('#/catch'); await ready()
await snap('card', 'CatchSight', 'Names, counts and measures the catch on the boat, and sends each haul home in one satellite message<br><br><span style="font-size:21px">A self-initiated demo by <b>Waqas Ahmad</b> for the Newcastle University and Succorfish KTP, ref 30013<br>The fish are real photos from the AutoFish data set (CC BY 4.0). The belt, the weather and the satellite are simulated.</span>', 8)
await see(page.getByRole('region', { name: 'Camera' }), 12)
await belt('Every fish named and measured as it passes', 'A network of 1.7 MB, running in the browser. It has never seen these fish. Dark red labels are below the minimum size.', 40)
await go('#/catch'); await page.reload(); await ready(); await slide('Water drops on the lens', 0.7); await slide('Movement', 0.4); await page.waitForTimeout(3500)
await see(page.getByRole('region', { name: 'Camera' }), 12)
await snap('bar', 'Drops on the lens, and a moving boat', 'Conditions can be changed live. The network was trained with simulated spray, salt, shaking and darkness.', 8)
await slide('Dried salt', 1); await page.getByText(/Poor picture/).waitFor({ timeout: 30000 })
await see(page.getByRole('region', { name: 'Camera' }), 12)
await snap('bar', 'It says when the picture cannot be trusted', 'The program looks for the known pattern of the belt. When it is lost, the crew is told to clean the lens.', 8)
await go('#/sea'); await page.waitForTimeout(3000); await see(page.getByRole('heading', { name: /Fish found as/ }), 20)
await snap('bar', `In the worst conditions: ${weather(R.sea.sea)}% of fish found, against ${weather(R.sea.clean)}%`, 'Blue was trained with sea conditions, orange on clean photos. Both were tested on fish they had not seen.', 10)
await go('#/boat')
await snap('bar', 'Small enough for a boat', `The camera computer runs C++ on ARM. An STM32 gateway needs ${(R.gateway.flash / 1024).toFixed(1)} KB of flash. The same C file runs on both, and in this page.`, 9)
await see(page.getByRole('heading', { name: 'What shrinking costs' }), 60)
await snap('bar', `Shrunk to a third of its size, still ${near.all.found}% found`, `Lengths are off by ${near.all.length_cm.toFixed(1)} cm on average. The ARM timings come from an automatic test on an ARM64 computer, not yet a camera board.`, 10)
await go('#/shore'); await page.getByText('Signature right').first().waitFor()
await snap('bar', 'A whole haul in one message', 'Every length class of every kind, signed on the boat, inside the 340 bytes of an Iridium message.', 9)
await page.getByRole('button', { name: /, byte 40,/ }).click(); await page.getByText('Refused').waitFor()
await snap('bar', 'Change one bit and the office refuses it', 'Nothing from a damaged or altered message is used.', 6)
await page.getByRole('button', { name: 'Undo' }).click(); await page.getByRole('button', { name: 'Lose message 2' }).click(); await page.getByText(/missing before/).waitFor()
await snap('bar', 'Lose a message and the gap shows', 'Every message carries a number and a link to the one before it.', 6)
await go('#/cost')
await snap('bar', 'Is it worth it?', 'Equipment and review costs come from a published WWF study. My own guesses are kept apart, and the page also says when the network does not pay.', 9)
await go('#/limits')
await snap('bar', 'What it does not show', 'One laboratory belt, five kinds of fish, no real vessel yet. The first job would be a trip to sea and video from one boat.', 9)
await snap('card', 'github.com/malikwaqas077/catchsight', 'PyTorch, ONNX Runtime, C, C++, STM32, WebAssembly, FastAPI, React<br>Tested on ARM64 and an emulated STM32, pytest, Playwright, Docker, CI<br><br><span style="font-size:21px">Live: waqas-thinkcentre-m91p.tail92ae0.ts.net/catchsight<br>Fish photos: AutoFish, Bengtson and others 2025, Aalborg University<br><br>Waqas Ahmad</span>', 6)
await browser.close()

const list = frames.map(([p, d]) => `file '${p}'\nduration ${d}`).join('\n') + `\nfile '${frames.at(-1)[0]}'\n`
writeFileSync(join(tmp, 'list.txt'), list)
execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', join(tmp, 'list.txt'),
  '-vf', 'scale=1920:1200:flags=lanczos,format=yuv420p', '-r', '25', '-c:v', 'libx264', '-crf', '20', '-movflags', '+faststart', out])
rmSync(tmp, { recursive: true, force: true })
console.log('wrote', out, frames.reduce((a, [, d]) => a + d, 0), 's')
