import { GoogleGenAI } from '@google/genai';

const apiKey = process.env.GEMINI_API_KEY;
if (!apiKey || apiKey === 'your_gemini_api_key_here') {
  console.error('Missing GEMINI_API_KEY in environment');
  process.exit(1);
}

const ai = new GoogleGenAI({ apiKey });
const aiBeta = new GoogleGenAI({ apiKey, httpOptions: { apiVersion: 'v1beta' } });

const results = {
  listedModels: [],
  probes: {},
};

try {
  const pager = await ai.models.list();
  for await (const m of pager) {
    const name = m.name?.replace(/^models\//, '') || '';
    if (
      name.includes('gemini-4') ||
      name.includes('gemini-3.8') ||
      name.includes('gemini-3.5') ||
      name.includes('gemini-3.1') ||
      name.includes('decision') ||
      name.includes('tts') ||
      name.includes('transcribe')
    ) {
      results.listedModels.push(name);
    }
  }
  results.listedModels.sort();
} catch (err) {
  results.listError = err.status || 'List unavailable';
}

async function probeInteraction(label, model, opts = {}) {
  const start = Date.now();
  try {
    const client = opts.beta ? aiBeta : ai;
    const resp = await client.interactions.create({
      model,
      store: false,
      input: opts.input ?? 'Reply with exactly: OK',
      ...(opts.extra || {}),
    });
    results.probes[label] = {
      ok: true,
      model,
      latencyMs: Date.now() - start,
      text: (resp.output_text || '').slice(0, 80),
      hasAudio: Boolean(resp.output_audio?.data),
      audioMime: resp.output_audio?.mime_type || null,
      usage: resp.usage || null,
    };
  } catch (err) {
    results.probes[label] = {
      ok: false,
      model,
      latencyMs: Date.now() - start,
      error: err.status || 'Request failed. Check network and API access.',
    };
  }
}

async function probeDecision(label, model) {
  const start = Date.now();
  try {
    const resp = await aiBeta.decisions.create({
      model,
      input: 'What is the latency of local audio transcription?',
      questions: {
        is_question: { type: 'noul', instructions: 'Is this a question?' },
        route: {
          type: 'choice',
          instructions: 'Choose best route.',
          criteria: {
            stage_qa: 'Great for live stage Q&A',
            ai_instant_answer: 'Quick factual answer',
          },
        },
        value: {
          type: 'score',
          instructions: 'Crowd value 0 to 2',
          criteria: ['Low', 'Medium', 'High'],
        },
      },
    });
    results.probes[label] = {
      ok: true,
      model,
      latencyMs: Date.now() - start,
      answers: resp.answers,
      usage: resp.usage || null,
    };
  } catch (err) {
    results.probes[label] = {
      ok: false,
      model,
      latencyMs: Date.now() - start,
      error: err.status || 'Request failed. Check network and API access.',
    };
  }
}

await Promise.all([
  probeInteraction('hydrogen', 'gemini-4-hydrogen'),
  probeInteraction('flash38', 'gemini-3.8-flash'),
  probeInteraction('flashLite35', 'gemini-3.5-flash-lite'),
  probeDecision('decision2', 'gemini-decision-2'),
  probeDecision('decision1', 'gemini-decision-1'),
  probeInteraction('tts38', 'gemini-3.8-flash-tts', {
    beta: true,
    input: [
      {
        type: 'user_input',
        content: [
          {
            type: 'text',
            text: 'Konbanwa everyone! Thanks for building with loopback tonight.',
            annotations: [
              {
                type: 'speech_metadata',
                style: 'warm and upbeat meetup MC',
              },
            ],
          },
        ],
      },
    ],
    extra: {
      response_format: { type: 'audio' },
      generation_config: { speech_config: [{ voice: 'Kore' }] },
    },
  }),
]);

console.log(JSON.stringify(results, null, 2));
