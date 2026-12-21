import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import { audioTopics } from './pages.ts';

// An original deck for the public sandbox. No PDF or participant data is fetched.
const exercises = [
  'One clip, two languages, three ways to listen.',
  'Ask the room which languages they use at work.',
  'Compare a written record with a spoken reply.',
  'Keep a short list of names to check by ear.',
  'What if the speaker changes languages mid-sentence?',
  'Compare the transcript with the intent you heard.',
  'Replay the same line with background noise.',
  'Track when a partial caption stops changing.',
  'Listen for corrections before confirming an order.',
  'Sort a request by intent before choosing a tool.',
  'What would you do if two scores were nearly equal?',
  'Play a bird call with and without street noise.',
  'Read one sentence in three different voices.',
  'Time the first sound, then listen for clarity.',
  'Hear the same line at two speaking speeds.',
  'Check the pronunciation of a name in context.',
  'Try a spoken response to a text prompt.',
  'Leave space for a listener to interrupt.',
  'Keep the original speech beside the translation.',
  'Ask a listener to flag missed words.',
  'Compare two voices without seeing their labels.',
  'Estimate usage for one minute of conversation.',
  'Decide which actions need confirmation.',
  'Try interrupting a reply halfway through.',
  'Test what happens after a short disconnect.',
  'Log the delay between speech and the first reply.',
  'Set a tempo and choose a starting instrument.',
  'Change one element and listen again.',
  'Compare a looping intro with a complete song.',
  'Let listeners choose the next change together.',
  'What would you try with a bilingual audience?',
];

export async function rehearsalDeck() {
  const pdf = await PDFDocument.create();
  const stamp = new Date('2026-01-01T00:00:00Z');
  pdf.setCreationDate(stamp);
  pdf.setModificationDate(stamp);
  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  for (const [i, topic] of audioTopics.entries()) {
    const page = pdf.addPage([960, 540]);
    const accent = rgb(0.5, 0.94, 0.88);
    const pale = rgb(0.79, 0.86, 1);
    page.drawRectangle({ width: 960, height: 540, color: rgb(0.04, 0.075, 0.17) });
    page.drawText('AI AUDIO    /    LISTENING LAB', {
      x: 54,
      y: 474,
      font: bold,
      size: 16,
      color: accent,
    });
    page.drawText(String(i + 1).padStart(2, '0') + '   /   31', {
      x: 824,
      y: 474,
      font: regular,
      size: 17,
      color: pale,
    });
    const title = i === 30 ? 'Any questions?' : topic;
    const size = Math.min(72, 850 / bold.widthOfTextAtSize(title, 1));
    page.drawText(title, { x: 52, y: 323, font: bold, size, color: rgb(1, 1, 1) });
    page.drawText(exercises[i], { x: 55, y: 266, font: regular, size: 26, color: pale });
    for (let j = 0; j < 142; j++) {
      const t = j / 141;
      const wave = Math.sin(j * 0.073 + i) * Math.cos(j * 0.12);
      const a = 2 + Math.sin(t * Math.PI) * (18 + 65 * Math.abs(wave)) * (0.66 + 0.34 * Math.sin(j * 5));
      page.drawLine({
        start: { x: 56 + j * 6, y: 128 - a },
        end: { x: 56 + j * 6, y: 128 + a },
        thickness: 3.3,
        color: rgb(0.37 + t * 0.18, 0.94 - 0.45 * t, 0.88 + 0.12 * t),
      });
    }
  }
  const bytes = await pdf.save();
  return new File([new Uint8Array(bytes)], 'Listening Lab.pdf', { type: 'application/pdf' });
}
