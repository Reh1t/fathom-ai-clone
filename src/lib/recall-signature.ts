import crypto from 'crypto'

/** How far a request's timestamp may be from now, so a captured request can't be replayed later. */
const TOLERANCE_SECONDS = 5 * 60

export type Verdict = { ok: true } | { ok: false; reason: string }

/**
 * Checks that a webhook came from Recall.ai (https://docs.recall.ai/docs/authenticating-requests-from-recallai):
 * an HMAC-SHA256 over `id.timestamp.body`, keyed with the base64 part of the `whsec_` secret, in the
 * `webhook-*` headers (or `svix-*` for accounts created before 2025-12-15). Fails closed without a secret.
 */
export function verifyRecallRequest(
  secret: string | undefined,
  headers: Headers,
  body: string,
  nowSeconds = Math.floor(Date.now() / 1000),
): Verdict {
  if (!secret) return { ok: false, reason: 'RECALL_WEBHOOK_SECRET is not set' }
  if (!secret.startsWith('whsec_')) return { ok: false, reason: 'RECALL_WEBHOOK_SECRET must start with whsec_' }

  // Base64 decoding drops invalid characters, so "whsec_" or "whsec_..." decode to an empty key anyone can sign with.
  const key = Buffer.from(secret.slice('whsec_'.length), 'base64')
  if (key.length === 0) return { ok: false, reason: 'RECALL_WEBHOOK_SECRET has no key after whsec_' }

  const id = headers.get('webhook-id') ?? headers.get('svix-id')
  const timestamp = headers.get('webhook-timestamp') ?? headers.get('svix-timestamp')
  const signatures = headers.get('webhook-signature') ?? headers.get('svix-signature')
  if (!id || !timestamp || !signatures) return { ok: false, reason: 'missing signature headers' }
  if (!/^\d+$/.test(timestamp) || Math.abs(nowSeconds - Number(timestamp)) > TOLERANCE_SECONDS) {
    return { ok: false, reason: 'stale timestamp' }
  }

  const expected = crypto.createHmac('sha256', key).update(`${id}.${timestamp}.${body}`).digest()
  for (const versioned of signatures.split(' ')) {
    const [version, signature] = versioned.split(',')
    if (version !== 'v1' || !signature) continue
    const given = Buffer.from(signature, 'base64')
    if (given.length === expected.length && crypto.timingSafeEqual(given, expected)) return { ok: true }
  }
  return { ok: false, reason: 'no matching signature' }
}
