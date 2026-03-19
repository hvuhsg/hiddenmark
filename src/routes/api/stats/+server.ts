import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ platform }) => {
	const db = platform?.env?.DB;
	if (!db) return json({ embed_count: 0, detect_count: 0, audio_embed_count: 0, audio_detect_count: 0 });

	const row = await db.prepare('SELECT embed_count, detect_count, audio_embed_count, audio_detect_count FROM stats WHERE id = 1').first<{
		embed_count: number;
		detect_count: number;
		audio_embed_count: number;
		audio_detect_count: number;
	}>();

	return json(row ?? { embed_count: 0, detect_count: 0, audio_embed_count: 0, audio_detect_count: 0 });
};

export const POST: RequestHandler = async ({ request, platform }) => {
	const db = platform?.env?.DB;
	if (!db) return json({ success: false }, { status: 503 });

	const { type, media } = await request.json();
	if (type !== 'embed' && type !== 'detect') {
		return json({ error: 'type must be "embed" or "detect"' }, { status: 400 });
	}

	const isAudio = media === 'audio';
	const column = isAudio
		? type === 'embed' ? 'audio_embed_count' : 'audio_detect_count'
		: type === 'embed' ? 'embed_count' : 'detect_count';
	await db.prepare(`UPDATE stats SET ${column} = ${column} + 1 WHERE id = 1`).run();

	return json({ success: true });
};
