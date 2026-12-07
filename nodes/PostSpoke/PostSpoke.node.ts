import {
	NodeApiError,
	NodeConnectionTypes,
	type IDataObject,
	type IExecuteFunctions,
	type ILoadOptionsFunctions,
	type INodeExecutionData,
	type INodeProperties,
	type INodePropertyOptions,
	type INodeType,
	type INodeTypeDescription,
	type JsonObject,
} from 'n8n-workflow';
import { buildPostBody, postSpokeRequest } from './GenericFunctions';

const forPost = (...operation: string[]) => ({ resource: ['post'], operation });

// Optional post fields, shared by Create (Additional Fields) and Update (Update Fields).
const postFields: INodeProperties[] = [
	{
		displayName: 'Media URLs',
		name: 'mediaUrls',
		type: 'string',
		default: '',
		placeholder: 'https://example.com/a.jpg, https://example.com/b.jpg',
		description: 'Comma-separated public URLs of images or videos to attach',
	},
	{
		displayName: 'Publish Immediately',
		name: 'runImmediately',
		type: 'boolean',
		default: false,
		description: 'Whether to publish right away instead of waiting for the scheduled time',
	},
	{
		displayName: 'Scheduled At',
		name: 'scheduledAt',
		type: 'dateTime',
		default: '',
		description: 'When to publish. Used with status Scheduled.',
	},
	{
		displayName: 'Status',
		name: 'status',
		type: 'options',
		default: 'scheduled',
		options: [
			{ name: 'Draft', value: 'draft' },
			{ name: 'Scheduled', value: 'scheduled' },
		],
	},
	{
		displayName: 'Timezone',
		name: 'timezone',
		type: 'string',
		default: '',
		placeholder: 'Europe/London',
		description: 'IANA timezone used to interpret Scheduled At. Defaults to your PostSpoke timezone.',
	},
];

const accountsField = (displayOptions: INodeProperties['displayOptions'], required: boolean): INodeProperties => ({
	displayName: 'Account Names or IDs',
	name: 'targetAccounts',
	type: 'multiOptions',
	required,
	default: [],
	typeOptions: { loadOptionsMethod: 'getAccounts' },
	description:
		'Accounts to post to. Required unless the post is a draft. Choose from the list, or specify IDs using an <a href="https://docs.n8n.io/code/expressions/">expression</a>.',
	displayOptions,
});

export class PostSpoke implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'PostSpoke',
		name: 'postSpoke',
		icon: { light: 'file:../../icons/postspoke.svg', dark: 'file:../../icons/postspoke.dark.svg' },
		group: ['output'],
		version: 1,
		subtitle: '={{$parameter["operation"] + ": " + $parameter["resource"]}}',
		description: 'Create, schedule and manage social media posts with PostSpoke',
		defaults: { name: 'PostSpoke' },
		usableAsTool: true,
		inputs: [NodeConnectionTypes.Main],
		outputs: [NodeConnectionTypes.Main],
		credentials: [{ name: 'postSpokeApi', required: true }],
		properties: [
			{
				displayName: 'Resource',
				name: 'resource',
				type: 'options',
				noDataExpression: true,
				default: 'post',
				options: [
					{ name: 'Account', value: 'account' },
					{ name: 'Post', value: 'post' },
				],
			},
			{
				displayName: 'Operation',
				name: 'operation',
				type: 'options',
				noDataExpression: true,
				default: 'getAll',
				displayOptions: { show: { resource: ['account'] } },
				options: [
					{
						name: 'Get Many',
						value: 'getAll',
						action: 'Get many accounts',
						description: 'List your connected social accounts',
					},
				],
			},
			{
				displayName: 'Operation',
				name: 'operation',
				type: 'options',
				noDataExpression: true,
				default: 'create',
				displayOptions: { show: { resource: ['post'] } },
				options: [
					{ name: 'Create', value: 'create', action: 'Create a post', description: 'Create a draft, scheduled or immediate post' },
					{ name: 'Delete', value: 'delete', action: 'Delete a post', description: 'Delete a post' },
					{ name: 'Get', value: 'get', action: 'Get a post', description: 'Get a post by ID' },
					{ name: 'Get Many', value: 'getAll', action: 'Get many posts', description: 'List your posts' },
					{ name: 'Update', value: 'update', action: 'Update a post', description: 'Edit or reschedule a post' },
				],
			},
			{
				displayName: 'Post ID',
				name: 'postId',
				type: 'string',
				required: true,
				default: '',
				displayOptions: { show: forPost('get', 'update', 'delete') },
			},
			{
				displayName: 'Content',
				name: 'content',
				type: 'string',
				typeOptions: { rows: 5 },
				required: true,
				default: '',
				displayOptions: { show: forPost('create') },
			},
			accountsField({ show: forPost('create') }, false),
			{
				displayName: 'Additional Fields',
				name: 'additionalFields',
				type: 'collection',
				placeholder: 'Add Field',
				default: {},
				displayOptions: { show: forPost('create') },
				options: postFields,
			},
			{
				displayName: 'Update Fields',
				name: 'updateFields',
				type: 'collection',
				placeholder: 'Add Field',
				default: {},
				displayOptions: { show: forPost('update') },
				options: [
					{
						displayName: 'Content',
						name: 'content',
						type: 'string',
						typeOptions: { rows: 5 },
						default: '',
					},
					accountsField(undefined, false),
					...postFields,
				],
			},
			{
				displayName: 'Limit',
				name: 'limit',
				type: 'number',
				typeOptions: { minValue: 1, maxValue: 100 },
				default: 50,
				description: 'Max number of results to return',
				displayOptions: { show: forPost('getAll') },
			},
			{
				displayName: 'Filters',
				name: 'filters',
				type: 'collection',
				placeholder: 'Add Filter',
				default: {},
				displayOptions: { show: forPost('getAll') },
				options: [
					{
						displayName: 'Status',
						name: 'status',
						type: 'options',
						default: 'published',
						options: [
							{ name: 'Cancelled', value: 'cancelled' },
							{ name: 'Draft', value: 'draft' },
							{ name: 'Failed', value: 'failed' },
							{ name: 'Published', value: 'published' },
							{ name: 'Publishing', value: 'publishing' },
							{ name: 'Scheduled', value: 'scheduled' },
						],
					},
				],
			},
		],
	};

	methods = {
		loadOptions: {
			async getAccounts(this: ILoadOptionsFunctions): Promise<INodePropertyOptions[]> {
				const { body } = await postSpokeRequest.call(this, 'GET', '/accounts');
				const accounts = (body.accounts ?? []) as Array<{
					id: string;
					platform: string;
					accountName?: string;
					accountHandle?: string;
				}>;
				return accounts.map((a) => ({
					name: `${a.platform}: ${a.accountName ?? a.accountHandle ?? a.id}`,
					value: a.id,
				}));
			},
		},
	};

	async execute(this: IExecuteFunctions): Promise<INodeExecutionData[][]> {
		const items = this.getInputData();
		const resource = this.getNodeParameter('resource', 0) as string;
		const operation = this.getNodeParameter('operation', 0) as string;
		const out: INodeExecutionData[] = [];

		for (let i = 0; i < items.length; i++) {
			try {
				let data: IDataObject | IDataObject[];
				if (resource === 'account') {
					const { body } = await postSpokeRequest.call(this, 'GET', '/accounts');
					data = body.accounts as IDataObject[];
				} else if (operation === 'create') {
					const body = buildPostBody(this.getNodeParameter('additionalFields', i) as IDataObject);
					body.content = this.getNodeParameter('content', i) as string;
					const targets = this.getNodeParameter('targetAccounts', i, []) as string[];
					if (targets.length) body.targetAccounts = targets;
					data = (await postSpokeRequest.call(this, 'POST', '/posts', { body })).body.post as IDataObject;
				} else if (operation === 'getAll') {
					const { status } = this.getNodeParameter('filters', i) as IDataObject;
					const qs: IDataObject = { limit: this.getNodeParameter('limit', i) as number };
					if (status) qs.status = status;
					data = (await postSpokeRequest.call(this, 'GET', '/posts', { qs })).body.posts as IDataObject[];
				} else {
					const path = `/posts/${encodeURIComponent(this.getNodeParameter('postId', i) as string)}`;
					if (operation === 'get') {
						data = (await postSpokeRequest.call(this, 'GET', path)).body.post as IDataObject;
					} else if (operation === 'update') {
						const body = buildPostBody(this.getNodeParameter('updateFields', i) as IDataObject);
						data = (await postSpokeRequest.call(this, 'PATCH', path, { body })).body.post as IDataObject;
					} else {
						await postSpokeRequest.call(this, 'DELETE', path);
						data = { success: true };
					}
				}
				out.push(
					...this.helpers.constructExecutionMetaData(this.helpers.returnJsonArray(data), {
						itemData: { item: i },
					}),
				);
			} catch (error) {
				if (!this.continueOnFail()) {
					throw new NodeApiError(this.getNode(), error as JsonObject, { itemIndex: i });
				}
				out.push({ json: { error: (error as Error).message }, pairedItem: { item: i } });
			}
		}
		return [out];
	}
}
