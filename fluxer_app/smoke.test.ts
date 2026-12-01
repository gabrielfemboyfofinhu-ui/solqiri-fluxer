import {getLocalSpeakingThresholdRms} from './src/features/voice/engine/VoiceSpeakingThreshold.ts';
import {
	isVoiceNoiseSuppressionBackend,
	VOICE_NOISE_SUPPRESSION_BACKENDS,
	getNoiseSuppressionBackendDescriptor,
} from './src/features/voice/utils/noise_suppression/NoiseSuppressionBackends.ts';

function assert(cond: boolean, msg: string) { if (!cond) throw new Error(msg); }
function close(a: number, b: number, tol = 1e-5) { return Math.abs(a - b) < tol; }

assert(VOICE_NOISE_SUPPRESSION_BACKENDS.length === 8, 'expected 8 backends');
assert(VOICE_NOISE_SUPPRESSION_BACKENDS[7] === 'krisp', 'krisp last');
assert(isVoiceNoiseSuppressionBackend('krisp'), 'krisp recognized');
assert(getNoiseSuppressionBackendDescriptor('krisp').engine === 'krisp', 'krisp engine');
assert(close(getLocalSpeakingThresholdRms(50), 0.008), 'threshold 50');
assert(close(getLocalSpeakingThresholdRms(0), 0.0003), 'threshold 0');
assert(close(getLocalSpeakingThresholdRms(100), 0.04), 'threshold 100');
console.log('ALL TESTS PASSED');
