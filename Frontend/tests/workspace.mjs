import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'

const base = process.env.TEST_ORIGIN
if (!/^http:\/\/127\.0\.0\.1:\d+$/.test(base) || process.env.ISOLATED_TEST !== 'yes')
  throw Error('Use an isolated local test database and test services.')
const browser = await chromium.launch({ channel: 'chrome', headless: true })
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
page.setDefaultTimeout(25000)
const errors = []
page.on('pageerror', (e) => errors.push(e.name))
page.on('response', (r) => {
  if (r.status() >= 400) console.log('HTTP', r.status(), new URL(r.url()).pathname)
})
page.on('console', (m) => {
  if (m.type() === 'error' && !m.text().includes('Failed to load resource'))
    errors.push(m.text().slice(0, 70))
})
const button = (name) => page.getByRole('button', { name, exact: true })
const api = page.request
const url = base + '/api/v1'
const password = 'Test' + randomUUID() + '2'
const email = randomUUID() + '@example.org'
const body =
  'Revenue: ₹100 crore\nPrevious-year revenue: ₹80 crore\nNet profit: ₹15 crore\nCurrent assets: ₹40 crore\nCurrent liabilities: ₹20 crore'
try {
  await page.goto(base + '/register')
  await page.fill('[name=name]', 'Test Analyst')
  await page.fill('[name=email]', email)
  await page.fill('[name=password]', password)
  await page.fill('[name=confirmPassword]', password + 'x')
  await button('Create account').click()
  await page.getByText('Passwords do not match.').waitFor()
  await page.fill('[name=confirmPassword]', password)
  await button('Create account').click()
  await page.getByLabel('Message', { exact: true }).waitFor()
  console.log('Registration and validation passed')
  assert.equal((await api.get(url + '/admin/users')).status(), 403)
  assert.equal((await api.post(url + '/enterprise/analyze', { data: {} })).status(), 403)
  assert.equal((await api.post(url + '/auth/logout')).status(), 200)
  await page.goto(base + '/login')
  await page.fill('[name=email]', email)
  await page.fill('[name=password]', password + 'x')
  await button('Sign in').click()
  await page.getByText(/Check your sign-in/).waitFor()
  await page.fill('[name=password]', password)
  await button('Sign in').click()
  await button('Attach files').waitFor()
  console.log('Login, rejected login, logout and role checks passed')
  await button('Appearance').first().click()
  await page.getByText('Dark', { exact: true }).last().click()
  await page.waitForFunction(() => document.documentElement.classList.contains('dark'))
  await button('Attach files').click()
  await page.getByText('Upload from device').click()
  await page
    .locator('input[type=file]')
    .setInputFiles({ name: 'statement.txt', mimeType: 'text/plain', buffer: Buffer.from(body) })
  await button('Upload 1').click()
  await page.waitForURL(/chat=/)
  const id = new URL(page.url()).searchParams.get('chat')
  const field = page.getByLabel('Message', { exact: true })
  await field.fill('Calculate the revenue growth')
  const send = button('Send message')
  await send.waitFor({ timeout: 240000 })
  await send.click()
  await page
    .getByText(/View sources/)
    .first()
    .waitFor({ timeout: 60000 })
  assert.match(await page.locator('.messages').innerText(), /25\s*%/)
  await page.locator('.citations summary').first().click()
  await page.locator('.citations button').first().click()
  await page
    .locator('.excerpt')
    .getByText(/₹100 crore/)
    .waitFor()
  await button('Close preview').click()
  await page.reload()
  await page
    .getByText(/View sources/)
    .first()
    .waitFor()
  assert.ok(await page.evaluate(() => document.documentElement.classList.contains('dark')))
  console.log('Upload, retrieval, calculation, citation preview, theme, reload passed')
  if (process.env.TEST_LIVE_PROVIDER === 'groq') {
    await field.fill("What is the company's reported revenue?")
    await send.click()
    await page.locator('.assistant').nth(1).locator('.citations').waitFor({ timeout: 95000 })
    assert.match(await page.locator('.assistant').nth(1).innerText(), /100/)
    console.log('Provider-enabled source lookup passed')
  }
  await button('Select documents').click()
  await page.getByRole('dialog').getByRole('checkbox').uncheck()
  await button('Apply selection (0)').click()
  await button('Select documents').click()
  await page.getByRole('dialog').getByRole('checkbox').check()
  await button('Apply selection (1)').click()
  await button('Edit as a new question').first().click()
  assert.equal(await field.inputValue(), 'Calculate the revenue growth')
  await field.fill('')
  const docs = (await (await api.get(url + '/documents')).json()).data
  const doc = docs[0]._id
  assert.equal(docs[0].status, 'processed')
  const chat = (await (await api.get(url + '/conversations/' + id)).json()).data
  assert.equal(chat.messages.length, process.env.TEST_LIVE_PROVIDER === 'groq' ? 4 : 2)
  assert.equal(chat.messages[1].citations[0].documentId, doc)
  assert.equal(
    (
      await api.patch(url + '/messages/' + chat.messages[1]._id + '/feedback', {
        data: { feedback: 'up' },
      })
    ).status(),
    200,
  )
  assert.equal((await api.get(url + '/analytics/export')).status(), 200)
  assert.equal((await api.get(url + '/analytics/user')).status(), 200)
  assert.equal(
    (
      await api.patch(url + '/conversations/' + id, { data: { pinned: true, title: 'Saved test' } })
    ).status(),
    200,
  )
  assert.equal((await (await api.get(url + '/conversations/search?q=Saved')).json()).data.total, 1)
  assert.equal(
    (await api.patch(url + '/documents/' + doc, { data: { fileName: 'updated.txt' } })).status(),
    200,
  )
  assert.equal(await (await api.get(url + '/documents/' + doc + '/file')).text(), body)
  for (const [name, buffer] of [
    ['bad.pdf', 'wrong'],
    ['empty.txt', ''],
    ['again.txt', body],
  ]) {
    const r = await api.post(url + '/documents/upload', {
      multipart: {
        conversationId: id,
        documents: {
          name,
          mimeType: name.endsWith('pdf') ? 'application/pdf' : 'text/plain',
          buffer: Buffer.from(buffer),
        },
      },
    })
    assert.equal(r.status(), name === 'again.txt' ? 409 : 400)
  }
  const second = await browser.newContext()
  assert.equal(
    (
      await second.request.post(url + '/auth/register', {
        data: {
          email: randomUUID() + '@example.org',
          name: 'Second User',
          password,
          confirmPassword: password,
        },
      })
    ).status(),
    201,
  )
  assert.equal((await second.request.get(url + '/documents/' + doc + '/file')).status(), 404)
  assert.equal((await second.request.get(url + '/conversations/' + id)).status(), 404)
  assert.equal(
    (await second.request.post(url + '/conversations', { data: { sourceIds: [doc] } })).status(),
    404,
  )
  await second.close()
  for (const [label, ext] of [
    ['PDF', '.pdf'],
    ['Markdown', '.md'],
    ['Word', '.docx'],
  ]) {
    await button('Export').first().click()
    const download = page.waitForEvent('download')
    await page.getByText('Export ' + label, { exact: true }).click()
    const file = await download
    assert.ok(file.suggestedFilename().endsWith(ext))
    assert.equal(await file.failure(), null)
  }
  await page.goto(base + '/settings')
  await page.fill('[name=name]', 'Edited Analyst')
  await button('Save profile').click()
  await page.getByText('Changes saved').waitFor()
  assert.equal((await (await api.get(url + '/auth/me')).json()).data.name, 'Edited Analyst')
  const changed = password + 'x'
  assert.equal(
    (
      await api.post(url + '/auth/change-password', {
        data: { currentPassword: password, newPassword: changed, confirmPassword: changed },
      })
    ).status(),
    200,
  )
  assert.equal((await api.post(url + '/auth/refresh')).status(), 200)
  console.log('Export downloads and settings passed')
  await page.goto(base + '/?chat=' + id)
  await page.setViewportSize({ width: 390, height: 844 })
  await button('Open navigation').click()
  await page.getByText('Document Library', { exact: true }).first().click()
  await page.waitForURL(/documents/)
  await page.getByText('updated.txt').first().waitFor()
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  console.log(
    'Feedback, usage, search, rename, download, bad uploads, isolation and mobile navigation passed',
  )
  await button('Grid view').click()
  await page.locator('.cards').getByText('updated.txt').waitFor()
  await page.getByPlaceholder('Search documents').fill('unknown file')
  await page.getByText('No matching files').waitFor()
  await page.getByPlaceholder('Search documents').fill('')
  await button('Actions for updated.txt').click()
  await page.getByText('Rebuild index', { exact: true }).click()
  const rebuilt = page.waitForResponse((r) => r.url().endsWith('/retry') && r.status() === 200)
  const listed = page.waitForResponse(
    (r) => r.url().endsWith('/documents') && r.request().method() === 'GET' && r.status() === 200,
  )
  await button('Rebuild').click()
  await listed
  await rebuilt
  await page.getByRole('dialog').waitFor({ state: 'hidden' })
  await page.locator('.cards .tag.processed').waitFor()
  const reindexed = (await (await api.get(url + '/documents')).json()).data.find(
    (d) => d._id === doc,
  )
  assert.equal(reindexed.status, 'processed')
  console.log('Source selection, edit, grid, filtering and reindex passed')
  assert.equal((await api.delete(url + '/documents/' + doc)).status(), 200)
  assert.equal((await api.get(url + '/documents/' + doc + '/file')).status(), 404)
  assert.equal((await api.delete(url + '/conversations/' + id)).status(), 200)
  assert.equal((await api.get(url + '/conversations/' + id)).status(), 404)
  await page.goto(base + '/settings')
  await button('Sign out').click()
  await page.waitForURL(/login/)
  assert.equal((await api.get(url + '/auth/me')).status(), 401)
  assert.deepEqual(errors, [])
  console.log('Cleanup and browser error checks passed')
} catch (e) {
  console.log(
    'Route',
    new URL(page.url()).pathname,
    'errors',
    errors,
    'controls',
    await page.locator('button').evaluateAll((nodes) =>
      nodes
        .map((n) => n.getAttribute('aria-label'))
        .filter(Boolean)
        .slice(-15),
    ),
  )
  throw e
} finally {
  await browser.close()
}
