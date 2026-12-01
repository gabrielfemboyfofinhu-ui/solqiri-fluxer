// SPDX-License-Identifier: AGPL-3.0-or-later

import {Logger} from '@app/features/platform/utils/AppLogger';
import NoiseSuppressionAvailability from '@app/features/voice/utils/noise_suppression/NoiseSuppressionAvailability';

const logger = new Logger('Krisp');

export const KRISP_SDK_MODULE_URL = '/krisp/krispsdk.mjs';

export interface KrispFilterHandle {
	node: AudioNode;
	ready: Promise<void>;
	dispose: () => void;
}

interface KrispSdkConstructor {
	new (options: {params: {models: {modelNC: string; model8: string}; useSharedArrayBuffer: boolean}}): KrispSdkInstance;
	isSupported?(): boolean;
}

interface KrispSdkInstance {
	init(): Promise<void>;
	createNoiseFilter(
		contextOrProps: AudioContext | {audioContext: AudioContext; enableOnceReady?: boolean; useVAD?: boolean; vad?: {threshold: number}},
		onReady?: () => void,
		onDispose?: () => void,
	): Promise<AudioNode & {enable?: () => void | Promise<void>; disable?: () => void | Promise<void>; setNoiseSuppressionLevel?: (level: number) => void}>;
}

let sdkPromise: Promise<KrispSdkInstance> | null = null;
let krispUnavailable = false;

function resolveKrispSdkConstructor(module: unknown): KrispSdkConstructor | null {
	if (!module || typeof module !== 'object') return null;
	const candidate = module as {default?: unknown; KrispSDK?: unknown};
	for (const value of [candidate.default, candidate.KrispSDK]) {
		if (typeof value === 'function') return value as KrispSdkConstructor;
	}
	return null;
}

async function loadKrispSdk(): Promise<KrispSdkInstance> {
	NoiseSuppressionAvailability.setKrispAssetState('loading');
	let response: Response;
	try {
		response = await fetch(KRISP_SDK_MODULE_URL, {credentials: 'same-origin', method: 'HEAD'});
	} catch (error) {
		throw new Error(`Krisp SDK request failed: ${error instanceof Error ? error.message : String(error)}`);
	}
	const contentType = response.headers.get('content-type') ?? '';
	if (!response.ok || !contentType.includes('javascript')) {
		throw new Error(`Krisp SDK is not installed (HTTP ${response.status}, content-type ${contentType})`);
	}
	const imported = await import(/* webpackIgnore: true */ KRISP_SDK_MODULE_URL);
	const Constructor = resolveKrispSdkConstructor(imported);
	if (!Constructor) throw new Error('Krisp SDK module did not export a constructor');
	if (typeof Constructor.isSupported === 'function' && !Constructor.isSupported()) {
		throw new Error('Krisp SDK is not supported in this browser');
	}
	const sdk = new Constructor({
		params: {
			models: {
				modelNC: '/krisp/model_nc_mq.kef',
				model8: '/krisp/model_8.kef',
			},
			useSharedArrayBuffer: false,
		},
	});
	await sdk.init();
	return sdk;
}

export function prefetchKrispAssets(): void {
	if (krispUnavailable || sdkPromise) return;
	const load = loadKrispSdk();
	sdkPromise = load;
	load.then(
		() => NoiseSuppressionAvailability.setKrispAssetState('ready'),
		(error: unknown) => {
			sdkPromise = null;
			krispUnavailable = true;
			NoiseSuppressionAvailability.setKrispAssetState('unavailable');
			NoiseSuppressionAvailability.markBackendFailed('krisp', 'assets', Date.now());
			logger.warn('Krisp SDK could not be loaded', {error: error instanceof Error ? error.message : String(error)});
		},
	);
}

export function isKrispSupported(): boolean {
	return NoiseSuppressionAvailability.krispAssets === 'ready';
}

export async function createKrispFilterNode(
	context: AudioContext,
	signal: AbortSignal,
	options: {onRuntimeFailure: (error: Error) => void},
): Promise<{node: AudioNode; ready: Promise<void>; dispose: () => void}> {
	if (!sdkPromise) prefetchKrispAssets();
	if (!sdkPromise) throw new Error('Krisp SDK is not available');
	const sdk = await sdkPromise;
	if (signal.aborted) throw signal.reason;
	let resolved = false;
	let readyResolve!: () => void;
	const ready = new Promise<void>((resolve) => {
		readyResolve = resolve;
	});
	const onReady = () => {
		if (resolved) return;
		resolved = true;
		readyResolve();
	};
	const onDispose = () => {
		options.onRuntimeFailure(new Error('Krisp filter disposed'));
	};
	const filterNode = await sdk.createNoiseFilter(context, onReady, onDispose);
	if (signal.aborted) {
		try {
			await filterNode.disable?.();
		} catch {}
		throw signal.reason;
	}
	try {
		await filterNode.enable?.();
	} catch (error) {
		options.onRuntimeFailure(error instanceof Error ? error : new Error(String(error)));
	}
	if (!resolved) onReady();
	const onProcessorError = () => options.onRuntimeFailure(new Error('Krisp filter raised a processor error'));
	filterNode.addEventListener?.('error', onProcessorError);
	const dispose = () => {
		try {
			filterNode.removeEventListener?.('error', onProcessorError);
		} catch {}
		try {
			void filterNode.disable?.();
		} catch {}
		try {
			(filterNode as {dispose?: () => void}).dispose?.();
		} catch {}
		try {
			filterNode.disconnect();
		} catch {}
	};
	return {node: filterNode, ready, dispose};
}
