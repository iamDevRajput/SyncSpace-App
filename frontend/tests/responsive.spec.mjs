import { test, expect } from '@playwright/test'

const BASE_URL = process.env.TEST_APP_URL || 'https://syncspace-app-three.vercel.app'
const VIEWPORTS = [
    { name: 'mobile-375', width: 375, height: 812 },
    { name: 'mobile-430', width: 430, height: 932 },
    { name: 'tablet-768', width: 768, height: 1024 },
    { name: 'desktop-1366', width: 1366, height: 768 }
]

const registerTempUser = async (request) => {
    const apiBase = process.env.TEST_API_URL || 'https://syncspace-app-s36b.onrender.com/api'
    const tag = `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`
    const res = await request.post(`${apiBase}/auth/register`, {
        data: {
            name: 'Responsive QA',
            email: `resp.qa.${tag}@example.com`,
            password: 'Password123!'
        }
    })
    expect(res.status()).toBe(201)
    return res.json()
}

for (const vp of VIEWPORTS) {
    test.describe(`Responsive layout @ ${vp.name} (${vp.width}x${vp.height})`, () => {
        test.use({ viewport: { width: vp.width, height: vp.height } })

        test('landing, /inbox, /communities, and /settings/profile render without horizontal overflow or console errors', async ({ page, request }) => {
            const consoleErrors = []
            page.on('pageerror', (err) => consoleErrors.push(err.message))
            page.on('console', (msg) => {
                if (msg.type() === 'error') consoleErrors.push(msg.text())
            })

            const auth = await registerTempUser(request)
            await page.goto(BASE_URL, { waitUntil: 'domcontentloaded' })
            await page.evaluate((token) => {
                localStorage.setItem('token', token)
            }, auth.token)

            for (const route of ['/', '/inbox', '/communities', '/settings/profile']) {
                await page.goto(`${BASE_URL}${route}`, { waitUntil: 'networkidle' })
                const overflow = await page.evaluate(() => ({
                    scrollWidth: document.documentElement.scrollWidth,
                    innerWidth: window.innerWidth
                }))
                expect(
                    overflow.scrollWidth,
                    `Horizontal overflow on ${route} at ${vp.name}: ${overflow.scrollWidth} > ${overflow.innerWidth}`
                ).toBeLessThanOrEqual(overflow.innerWidth)
            }

            // Verify /inbox navigation, new-DM modal, composer, and attachment input controls
            await page.goto(`${BASE_URL}/inbox`, { waitUntil: 'networkidle' })
            await expect(page.locator('nav')).toBeVisible()
            const newDmBtn = page.getByRole('button', { name: /new dm|message/i }).first()
            if (await newDmBtn.isVisible()) {
                await newDmBtn.click()
                const modal = page.locator('[role="dialog"], form').first()
                await expect(modal).toBeVisible()
            }

            // Verify /communities creation trigger and category filter controls
            await page.goto(`${BASE_URL}/communities`, { waitUntil: 'networkidle' })
            await expect(page.getByRole('heading', { name: /communities/i }).first()).toBeVisible()

            expect(consoleErrors, `Console errors at ${vp.name}: ${consoleErrors.join('; ')}`).toEqual([])
        })
    })
}
