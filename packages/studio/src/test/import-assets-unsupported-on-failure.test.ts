import {afterEach, expect, mock, test} from 'bun:test';

const notifications: string[] = [];

mock.module('../components/Notifications/NotificationCenter', () => ({
	showNotification: (content: string) => {
		notifications.push(content);
	},
}));

mock.module('../api/write-static-file', () => ({
	writeStaticFile: async ({filePath}: {filePath: string}) => {
		if (filePath.includes('\\')) {
			throw new Error('File path cannot contain backslashes');
		}
	},
}));

mock.module('../helpers/use-media-metadata', () => ({
	getMediaMetadata: async () => ({
		duration: 0.02,
		videoTiming: null,
		format: 'wav',
		width: null,
		height: null,
		videoCodec: null,
		audioCodec: 'pcm',
		fps: null,
		isHdr: null,
		sampleRate: 8000,
		hasVideoTrack: false,
		hasAudioTrack: true,
	}),
	getCachedMediaMetadata: () => undefined,
}));

const {importAssets} = await import('../components/import-assets');

const makeShortWavBytes = () => {
	const sampleRate = 8000;
	const numSamples = Math.floor(sampleRate * 0.02);
	const wav = Buffer.alloc(44 + numSamples * 2);
	wav.write('RIFF', 0);
	wav.writeUInt32LE(wav.length - 8, 4);
	wav.write('WAVEfmt ', 8);
	wav.writeUInt32LE(16, 16);
	wav.writeUInt16LE(1, 20);
	wav.writeUInt16LE(1, 22);
	wav.writeUInt32LE(sampleRate, 24);
	wav.writeUInt32LE(sampleRate * 2, 28);
	wav.writeUInt16LE(2, 32);
	wav.writeUInt16LE(16, 34);
	wav.write('data', 36);
	wav.writeUInt32LE(wav.length - 44, 40);
	return wav;
};

const originalStaticFiles = window.remotion_staticFiles;

afterEach(() => {
	notifications.length = 0;
	window.remotion_staticFiles = originalStaticFiles;
});

const importAssetsWithFailingAudioInsert = async (files: File[]) => {
	await importAssets({
		insert: async (request) => {
			if (
				request.element.type === 'asset' &&
				request.element.assetType === 'audio'
			) {
				notifications.push('durationInFrames must be a positive number');
				return false;
			}

			return true;
		},
		compositionFile: 'src/Root.tsx',
		compositionId: 'Drops',
		destinationDimensions: {width: 1280, height: 720},
		dropPosition: null,
		files,
		fps: 30,
		from: null,
		preferCompositionStart: null,
		svgImportMode: 'image',
	});
};

test('reports unsupported files when another dropped file fails to insert', async () => {
	window.remotion_staticFiles = [];

	const wavBytes = makeShortWavBytes();
	await importAssetsWithFailingAudioInsert([
		new File(['hello'], 'example.txt'),
		new File([wavBytes], 'short.wav'),
	]);

	expect(notifications).toContain(
		'Cannot add example.txt: Unsupported file type',
	);
	expect(notifications).toContain('durationInFrames must be a positive number');
});

test('reports unsupported files when writeStaticFile fails for another file', async () => {
	window.remotion_staticFiles = [];

	const wavBytes = makeShortWavBytes();
	await importAssets({
		insert: async () => true,
		compositionFile: 'src/Root.tsx',
		compositionId: 'Drops',
		destinationDimensions: {width: 1280, height: 720},
		dropPosition: null,
		files: [
			new File(['hello'], 'example.txt'),
			new File([wavBytes], 'bad\\name.wav'),
		],
		fps: 30,
		from: null,
		preferCompositionStart: null,
		svgImportMode: 'image',
	});

	expect(notifications).toContain(
		'Cannot add example.txt: Unsupported file type',
	);
	expect(notifications.some((message) => message.includes('backslash'))).toBe(
		true,
	);
});
