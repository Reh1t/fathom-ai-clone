/** @jest-environment node */
const findUnique = jest.fn()
const update = jest.fn()
jest.mock('@/lib/db', () => ({ __esModule: true, get default() { return { meeting: { findUnique, update } } } }))
jest.mock('@/services/ai.service', () => ({ aiService: { generateSummary: jest.fn() } }))

import { POST } from '@/app/api/webhooks/recall/route'

const BODY = JSON.stringify({ event: 'bot.done', data: { bot: { id: 'bot_1' } } })

beforeEach(() => {
  jest.clearAllMocks()
  process.env.RECALL_WEBHOOK_SECRET = `whsec_${Buffer.from('k').toString('base64')}`
})

it('an unsigned request is refused and changes nothing', async () => {
  const res = await POST(new Request('http://x/api/webhooks/recall', { method: 'POST', body: BODY }))
  expect(res.status).toBe(401)
  expect(findUnique).not.toHaveBeenCalled()
  expect(update).not.toHaveBeenCalled()
})

it('without a configured secret every request is refused', async () => {
  delete process.env.RECALL_WEBHOOK_SECRET
  const res = await POST(new Request('http://x/api/webhooks/recall', { method: 'POST', body: BODY }))
  expect(res.status).toBe(401)
  expect(findUnique).not.toHaveBeenCalled()
})

it('a request Recall signed is processed', async () => {
  const crypto = jest.requireActual('crypto')
  const ts = String(Math.floor(Date.now() / 1000))
  const sig = crypto.createHmac('sha256', Buffer.from('k')).update(`msg_1.${ts}.${BODY}`).digest('base64')
  findUnique.mockResolvedValue(null) // unknown bot: 404 after the signature check
  const res = await POST(
    new Request('http://x/api/webhooks/recall', {
      method: 'POST',
      body: BODY,
      headers: { 'webhook-id': 'msg_1', 'webhook-timestamp': ts, 'webhook-signature': `v1,${sig}` },
    }),
  )
  expect(res.status).toBe(404)
  expect(findUnique).toHaveBeenCalledWith({ where: { recallId: 'bot_1' } })
})
