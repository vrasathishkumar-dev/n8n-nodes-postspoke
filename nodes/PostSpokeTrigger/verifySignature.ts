import { createHmac, timingSafeEqual } from 'node:crypto';

const TOLERANCE_SECONDS = 300;

/** Checks `X-PostSpoke-Signature: t=<unix>,v1=<hex>` = HMAC-SHA256(secret, `${t}.${rawBody}`), at most 5 minutes old. */
export function verifySignature(
	secret: string | undefined,
	header: string | undefined,
	rawBody: Uint8Array | undefined,
	nowSeconds = Date.now() / 1000,
): boolean {
	if (!secret || !header || !rawBody) return false;
	const t = /(?:^|,)t=(\d+)/.exec(header)?.[1];
	const v1 = /(?:^|,)v1=([0-9a-f]{64})/.exec(header)?.[1];
	if (!t || !v1 || Math.abs(nowSeconds - Number(t)) > TOLERANCE_SECONDS) return false;
	const expected = createHmac('sha256', secret).update(`${t}.`).update(rawBody).digest();
	return timingSafeEqual(expected, Buffer.from(v1, 'hex'));
}
