Published source: https://github.com/vrasathishkumar-dev/n8n-nodes-postspoke

# n8n-nodes-postspoke

n8n community nodes for [PostSpoke](https://postspoke.com): create, schedule and manage social posts from a workflow, and start workflows when a post is published or fails.

Includes two nodes:

- **PostSpoke**: posts and accounts (also usable as an AI agent tool).
- **PostSpoke Trigger**: fires on `post.published` and `post.failed`.

## Install

In n8n: **Settings > Community Nodes > Install**, enter `n8n-nodes-postspoke`.
Self-hosted instances that have not enabled unverified packages must set `N8N_UNVERIFIED_PACKAGES_ENABLED=true` until the node is verified by n8n. See the [n8n community nodes guide](https://docs.n8n.io/integrations/community-nodes/installation/).

## Credentials

1. In PostSpoke open **Settings > API keys** and create a key (`psk_live_...`). A read-only key cannot create posts or webhooks.
2. In n8n create a **PostSpoke API** credential and paste the key. Saving runs a test call (`GET /me`).

The base URL defaults to `https://api.postspoke.com/api/v1`. Every request is sent with `X-PostSpoke-Client: n8n`, so posts are labeled as coming from n8n. The API allows 60 requests per minute per key.

## Operations

| Resource | Operation | Notes |
| --- | --- | --- |
| Post | Create | Content, target accounts (picked from your connected accounts), and optional status (`draft`/`scheduled`), scheduled time, timezone, publish immediately, media URLs (comma-separated). Accounts are required unless the post is a draft. |
| Post | Get | By post ID. |
| Post | Get Many | Optional status filter, limit 1 to 100 (the API has no pagination yet). |
| Post | Update | Change any field of a post that is not published yet. |
| Post | Delete | By post ID. |
| Account | Get Many | Lists connected accounts and their IDs. |

API errors are shown with the message PostSpoke returns (for example `targetAccounts is required`). Enable **Continue On Fail** to handle them in the workflow.

## Trigger

**PostSpoke Trigger** registers a webhook in PostSpoke (`POST /webhooks`) when the workflow is activated and removes it when deactivated. Choose `Post Published`, `Post Failed`, or both. Each delivery is verified with the `X-PostSpoke-Signature` header (HMAC-SHA256 over `<timestamp>.<raw body>` with the webhook secret, rejected when older than 5 minutes); invalid requests get a 401 and do not start the workflow. The output is the event: `{ id, type, createdAt, data: { post } }`.

PostSpoke only accepts public `https` webhook URLs in production, so a self-hosted n8n needs a public HTTPS `WEBHOOK_URL`. An account can hold at most 20 webhooks.

## Example

Cross-post a new blog entry and get told if it fails:

1. **RSS Feed Trigger** > **PostSpoke** (Post, Create): Content `{{ $json.title }} {{ $json.link }}`, pick accounts, Additional Fields > Publish Immediately.
2. Second workflow: **PostSpoke Trigger** (Post Failed) > **Slack** (message with `{{ $json.data.post.content }}`).

## Development

```
yarn install      # or npm install
yarn build        # n8n-node build
yarn lint         # n8n community-node lint rules
yarn test         # build + unit tests (node:test)
yarn dev          # run n8n with the node loaded (needs Docker)
```

## Publishing (owner notes)

This folder is meant to live in its own public GitHub repository. The workflow in `.github/workflows/publish.yml` only runs after the folder is moved there as the repo root. The `package.json` and `*.node.json` links point at `vrasathishkumar-dev/n8n-nodes-postspoke`. The source is published there. Either configure npm Trusted Publishing for the package (workflow `publish.yml`) or add an `NPM_TOKEN` repository secret. Push a tag such as `0.1.0` to publish with provenance, which n8n verification requires.

## License

[MIT](LICENSE)
