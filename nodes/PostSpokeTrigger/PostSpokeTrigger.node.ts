import {
	NodeConnectionTypes,
	type IHookFunctions,
	type INodeType,
	type INodeTypeDescription,
	type IWebhookFunctions,
	type IWebhookResponseData,
} from 'n8n-workflow';
import { postSpokeRequest } from '../PostSpoke/GenericFunctions';
import { verifySignature } from './verifySignature';

export class PostSpokeTrigger implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'PostSpoke Trigger',
		name: 'postSpokeTrigger',
		icon: { light: 'file:../../icons/postspoke.svg', dark: 'file:../../icons/postspoke.dark.svg' },
		group: ['trigger'],
		version: 1,
		subtitle: '={{$parameter["events"].join(", ")}}',
		description: 'Starts the workflow when a PostSpoke post is published or fails',
		defaults: { name: 'PostSpoke Trigger' },
		inputs: [],
		outputs: [NodeConnectionTypes.Main],
		credentials: [{ name: 'postSpokeApi', required: true }],
		webhooks: [
			{ name: 'default', httpMethod: 'POST', responseMode: 'onReceived', path: 'webhook' },
		],
		properties: [
			{
				displayName: 'Events',
				name: 'events',
				type: 'multiOptions',
				required: true,
				default: ['post.published'],
				options: [
					{
						name: 'Post Failed',
						value: 'post.failed',
						description: 'A post failed to publish',
					},
					{
						name: 'Post Published',
						value: 'post.published',
						description: 'A post was published',
					},
				],
			},
		],
	};

	webhookMethods = {
		default: {
			async checkExists(this: IHookFunctions): Promise<boolean> {
				const data = this.getWorkflowStaticData('node');
				// The signing secret is only returned on create, so a webhook without a stored secret is unusable.
				if (!data.webhookId || !data.webhookSecret) return false;
				const res = await postSpokeRequest.call(this, 'GET', `/webhooks/${data.webhookId as string}`, {
					allow404: true,
				});
				if (res.statusCode === 404) {
					delete data.webhookId;
					delete data.webhookSecret;
					return false;
				}
				return res.body.active === true && res.body.url === this.getNodeWebhookUrl('default');
			},
			async create(this: IHookFunctions): Promise<boolean> {
				const data = this.getWorkflowStaticData('node');
				const { body } = await postSpokeRequest.call(this, 'POST', '/webhooks', {
					body: {
						url: this.getNodeWebhookUrl('default'),
						events: this.getNodeParameter('events') as string[],
					},
				});
				if (!body.id || !body.secret) return false;
				data.webhookId = body.id;
				data.webhookSecret = body.secret;
				return true;
			},
			async delete(this: IHookFunctions): Promise<boolean> {
				const data = this.getWorkflowStaticData('node');
				if (data.webhookId) {
					await postSpokeRequest.call(this, 'DELETE', `/webhooks/${data.webhookId as string}`, {
						allow404: true,
					});
				}
				delete data.webhookId;
				delete data.webhookSecret;
				return true;
			},
		},
	};

	async webhook(this: IWebhookFunctions): Promise<IWebhookResponseData> {
		const req = this.getRequestObject();
		const secret = this.getWorkflowStaticData('node').webhookSecret as string | undefined;
		if (!verifySignature(secret, req.header('x-postspoke-signature'), req.rawBody)) {
			this.getResponseObject().status(401).send('Invalid signature').end();
			return { noWebhookResponse: true };
		}
		return { workflowData: [this.helpers.returnJsonArray(this.getBodyData())] };
	}
}
