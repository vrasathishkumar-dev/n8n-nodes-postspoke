import type {
	IDataObject,
	IExecuteFunctions,
	IHookFunctions,
	IHttpRequestMethods,
	ILoadOptionsFunctions,
	JsonObject,
} from 'n8n-workflow';
import { NodeApiError } from 'n8n-workflow';

type Ctx = IExecuteFunctions | IHookFunctions | ILoadOptionsFunctions;

export interface ApiResponse {
	statusCode: number;
	body: IDataObject;
}

/** Calls the PostSpoke API. Throws a NodeApiError carrying the API `message`; a 404 is returned only if `allow404`. */
export async function postSpokeRequest(
	this: Ctx,
	method: IHttpRequestMethods,
	path: string,
	options: { body?: IDataObject; qs?: IDataObject; allow404?: boolean } = {},
): Promise<ApiResponse> {
	const { baseUrl } = await this.getCredentials('postSpokeApi');
	const res = (await this.helpers.httpRequestWithAuthentication.call(this, 'postSpokeApi', {
		method,
		url: `${String(baseUrl || 'https://api.postspoke.com/api/v1').replace(/\/+$/, '')}${path}`,
		body: options.body,
		qs: options.qs,
		json: true,
		ignoreHttpStatusErrors: true,
		returnFullResponse: true,
	})) as { statusCode: number; body?: IDataObject | string };

	const body = typeof res.body === 'object' && res.body !== null ? res.body : {};
	if (res.statusCode >= 400 && !(options.allow404 && res.statusCode === 404)) {
		const message = typeof body.message === 'string' ? body.message : `HTTP ${res.statusCode}`;
		throw new NodeApiError(this.getNode(), { ...body, message } as JsonObject, {
			httpCode: String(res.statusCode),
			message,
		});
	}
	return { statusCode: res.statusCode, body };
}

/** Drops unset fields and turns the comma-separated Media URLs into the array the API expects. */
export function buildPostBody(fields: IDataObject): IDataObject {
	const body: IDataObject = {};
	for (const [key, value] of Object.entries(fields)) {
		if (value === '' || value === undefined) continue;
		body[key] =
			key === 'mediaUrls'
				? String(value).split(',').map((u) => u.trim()).filter(Boolean)
				: value;
	}
	return body;
}
