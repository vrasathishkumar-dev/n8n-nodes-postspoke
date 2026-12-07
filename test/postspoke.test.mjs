import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { verifySignature } from '../dist/nodes/PostSpokeTrigger/verifySignature.js';
import { buildPostBody, postSpokeRequest } from '../dist/nodes/PostSpoke/GenericFunctions.js';

const secret = 'whsec_test';
const body = Buffer.from('{"id":"e1","type":"post.published","data":{"post":{"id":"p1"}}}');
const sign = (t, b = body, s = secret) => `t=${t},v1=${createHmac('sha256', s).update(`${t}.`).update(b).digest('hex')}`;
const now = 1_800_000_000;

test('verifySignature accepts a fresh valid signature', () => {
	assert.equal(verifySignature(secret, sign(now), body, now + 10), true);
});
test('verifySignature rejects tampering, wrong secret, stale, malformed and missing input', () => {
	assert.equal(verifySignature(secret, sign(now), Buffer.from('{}'), now), false);
	assert.equal(verifySignature(secret, sign(now, body, 'other'), body, now), false);
	assert.equal(verifySignature(secret, sign(now), body, now + 301), false);
	assert.equal(verifySignature(secret, sign(now), body, now - 301), false);
	assert.equal(verifySignature(secret, 'garbage', body, now), false);
	assert.equal(verifySignature(secret, sign(now), undefined, now), false);
	assert.equal(verifySignature(undefined, sign(now), body, now), false);
});

test('buildPostBody drops empty values and splits media URLs', () => {
	assert.deepEqual(
		buildPostBody({ status: 'draft', scheduledAt: '', timezone: '', mediaUrls: ' https://a/x.jpg, https://a/y.jpg ,', runImmediately: false }),
		{ status: 'draft', mediaUrls: ['https://a/x.jpg', 'https://a/y.jpg'], runImmediately: false },
	);
});

const ctx = (res, calls) => ({
	getCredentials: async () => ({ baseUrl: 'https://x.test/api/v1/' }),
	getNode: () => ({ name: 'PostSpoke', type: 'n8n-nodes-postspoke.postSpoke', typeVersion: 1, position: [0, 0], parameters: {}, id: '1' }),
	helpers: { httpRequestWithAuthentication: async (cred, opts) => { calls.push({ cred, opts }); return res; } },
});

test('postSpokeRequest builds the authenticated request', async () => {
	const calls = [];
	const r = await postSpokeRequest.call(ctx({ statusCode: 201, body: { post: { id: 'p1' } } }, calls), 'POST', '/posts', { body: { content: 'hi' } });
	assert.equal(r.body.post.id, 'p1');
	assert.equal(calls[0].cred, 'postSpokeApi');
	assert.equal(calls[0].opts.url, 'https://x.test/api/v1/posts');
	assert.equal(calls[0].opts.method, 'POST');
	assert.deepEqual(calls[0].opts.body, { content: 'hi' });
});
test('postSpokeRequest surfaces the API message and honours allow404', async () => {
	const res = { statusCode: 400, body: { success: false, message: 'targetAccounts is required' } };
	await assert.rejects(postSpokeRequest.call(ctx(res, []), 'POST', '/posts'), /targetAccounts is required/);
	const r = await postSpokeRequest.call(ctx({ statusCode: 404, body: { message: 'nope' } }, []), 'GET', '/webhooks/x', { allow404: true });
	assert.equal(r.statusCode, 404);
});
