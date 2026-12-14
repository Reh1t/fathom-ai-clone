/** @jest-environment node */
import crypto from 'crypto'
import { verifyRecallRequest } from '@/lib/recall-signature'

const KEY = Buffer.from('test-signing-key-not-a-real-secret')
const SECRET = `whsec_${KEY.toString('base64')}`
const BODY = JSON.stringify({ event: 'bot.done', data: { bot: { id: 'bot_1' } } })
const NOW = 1_765_000_000

function sign(id: string, ts: string, body: string, key = KEY) {
  return 'v1,' + crypto.createHmac('sha256', key).update(`${id}.${ts}.${body}`).digest('base64')
}

function headers(over: Record<string, string> = {}) {
  const ts = String(NOW)
  return new Headers({ 'webhook-id': 'msg_1', 'webhook-timestamp': ts, 'webhook-signature': sign('msg_1', ts, BODY), ...over })
}

describe('verifyRecallRequest', () => {
  it('accepts a request Recall signed', () => {
    expect(verifyRecallRequest(SECRET, headers(), BODY, NOW)).toEqual({ ok: true })
  })

  it('accepts the legacy svix-* headers', () => {
    const ts = String(NOW)
    const h = new Headers({ 'svix-id': 'msg_2', 'svix-timestamp': ts, 'svix-signature': sign('msg_2', ts, BODY) })
    expect(verifyRecallRequest(SECRET, h, BODY, NOW).ok).toBe(true)
  })

  it('accepts any one matching signature among several', () => {
    const h = headers({ 'webhook-signature': `v1,AAAA ${sign('msg_1', String(NOW), BODY)}` })
    expect(verifyRecallRequest(SECRET, h, BODY, NOW).ok).toBe(true)
  })

  it.each([
    ['a changed body', headers(), BODY.replace('bot_1', 'bot_2')],
    ['a signature made with another key', headers({ 'webhook-signature': sign('msg_1', String(NOW), BODY, Buffer.from('other')) }), BODY],
    ['no signature headers', new Headers(), BODY],
  ])('rejects %s', (_name, h, body) => {
    expect(verifyRecallRequest(SECRET, h, body, NOW).ok).toBe(false)
  })

  it('rejects a replay older than 5 minutes', () => {
    const old = String(NOW - 301)
    const h = headers({ 'webhook-timestamp': old, 'webhook-signature': sign('msg_1', old, BODY) })
    expect(verifyRecallRequest(SECRET, h, BODY, NOW)).toEqual({ ok: false, reason: 'stale timestamp' })
  })

  it.each(['whsec_', 'whsec_...', 'whsec_!!!!'])('refuses a secret with no key in it (%s): its HMAC is public', (secret) => {
    const empty = Buffer.alloc(0)
    const h = headers({ 'webhook-signature': sign('msg_1', String(NOW), BODY, empty) })
    expect(verifyRecallRequest(secret, h, BODY, NOW)).toEqual({ ok: false, reason: 'RECALL_WEBHOOK_SECRET has no key after whsec_' })
  })

  it('refuses everything without a configured secret, and never echoes the secret', () => {
    expect(verifyRecallRequest(undefined, headers(), BODY, NOW)).toEqual({ ok: false, reason: 'RECALL_WEBHOOK_SECRET is not set' })
    const bad = verifyRecallRequest('not-a-whsec-secret', headers(), BODY, NOW)
    expect(bad.ok).toBe(false)
    expect(JSON.stringify(bad)).not.toContain('not-a-whsec-secret')
  })
})
