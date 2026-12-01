// SPDX-License-Identifier: AGPL-3.0-or-later

import {createVoiceSoftClipNode} from '@app/features/voice/engine/VoiceSharedAudioContext';
import {
	type VoiceInputChannelCount,
	type VoiceInputConfig,
	VoiceInputGraph,
} from '@app/features/voice/utils/VoiceInputProcessor';

import type {VoiceInputLevel} from '@app/features/voice/utils/VoiceActivityGate';

export interface MicTestAudioGraph {
	analyser: AnalyserNode;
	outputGain: GainNode;
	softClipOutput: AudioNode;
	playbackTarget: AudioNode;
	readGateState: () => VoiceInputLevel | null;
	configure: () => Promise<void>;
	dispose: () => void;
}

interface CreateMicTestAudioGraphOptions {
	signal: AbortSignal;
	source: MediaStreamAudioSourceNode;
	sourceTrack: MediaStreamTrack;
	channelCount: VoiceInputChannelCount;
	resolveConfig: () => VoiceInputConfig;
	outputGain: number;
	playbackTarget: AudioNode;
	playbackDelaySeconds: number;
}

export function createMicTestAudioGraph({
	signal,
	source,
	sourceTrack,
	channelCount,
	resolveConfig,
	outputGain,
	playbackTarget,
	playbackDelaySeconds,
}: CreateMicTestAudioGraphOptions): MicTestAudioGraph {
	signal.throwIfAborted();
	const audioContext = source.context as AudioContext;
	const gateLevelRef = {current: null as VoiceInputLevel | null};
	const inputGraph = new VoiceInputGraph(audioContext, channelCount, resolveConfig, (level) => {
		gateLevelRef.current = level;
	});
	inputGraph.setSourceNode(sourceTrack, source);
	const analyser = audioContext.createAnalyser();
	const delay = audioContext.createDelay(Math.max(1, playbackDelaySeconds + 0.25));
	const outputGainNode = audioContext.createGain();
	analyser.fftSize = 2048;
	analyser.smoothingTimeConstant = 0.2;
	delay.delayTime.value = playbackDelaySeconds;
	outputGainNode.gain.value = outputGain;
	const softClip = createVoiceSoftClipNode(audioContext);
	const softClipInput = softClip?.input ?? outputGainNode;
	const softClipOutput: AudioNode = softClip?.output ?? outputGainNode;
	inputGraph.output.connect(analyser);
	analyser.connect(delay);
	delay.connect(outputGainNode);
	if (softClip) outputGainNode.connect(softClip.input);
	softClipOutput.connect(playbackTarget);
	void inputGraph.configure();

	let disposed = false;
	const dispose = () => {
		if (disposed) return;
		disposed = true;
		signal.removeEventListener('abort', dispose);
		inputGraph.dispose();
		analyser.disconnect();
		delay.disconnect();
		outputGainNode.disconnect();
		softClipInput.disconnect();
		softClipOutput.disconnect();
	};
	signal.addEventListener('abort', dispose, {once: true});

	return {
		analyser,
		outputGain: outputGainNode,
		softClipOutput,
		playbackTarget,
		readGateState: () => gateLevelRef.current,
		configure: () => inputGraph.configure(),
		dispose,
	};
}
