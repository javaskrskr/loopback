import { GoogleGenAI } from '@google/genai';
import { managedRequest } from '../server/managed.ts';

const ai = new GoogleGenAI({apiKey: process.env.GEMINI_API_KEY, apiVersion: 'v1beta'});
try {
  const resp = await ai.interactions.create(managedRequest({
    input: 'Return a JSON object with title equal to Loopback.',
    response_format: {
      type: 'text', mime_type: 'application/json',
      schema: {type: 'object', properties: {title: {type: 'string'}}, required: ['title']},
    },
  }), {timeout: 60000});
  if (JSON.parse(resp.output_text || '{}').title !== 'Loopback') throw new Error('Expected a JSON title.');
  console.log('Managed agent returned valid JSON.', resp.status, resp.usage);
} catch (err) {
  console.error('Managed probe failed', err.status || 'Check network, API access and JSON response.');
  process.exitCode = 1;
}
