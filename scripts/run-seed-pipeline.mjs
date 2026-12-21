import fs from 'node:fs';
import path from 'node:path';
import {
  buildSlidesFromClusters,
  runAggregationAndDecisions,
  runAiEditSlides,
  runMcWrapupTts,
  runPersonalBuildBrief,
  runStarterDemoGenerator,
  runSubmitPipeline,
} from '../server/core.ts';
import { loadEventConfig } from '../server/utils.ts';

async function main() {
  const pipelineStart = Date.now();
  const cfg = loadEventConfig();
  const seedPath = path.resolve(process.cwd(), 'src/data/seed-inputs.json');
  const seedInputs = JSON.parse(fs.readFileSync(seedPath, 'utf-8'));

  console.log(`[1/6] Running Collector + Safety Guard on ${seedInputs.length} bilingual inputs...`);
  const usageLog = [];
  const submissions = [];

  // Run in small batches of 4 to stay fast and avoid rate spikes
  for (let i = 0; i < seedInputs.length; i += 4) {
    const batch = seedInputs.slice(i, i + 4);
    const out = await Promise.all(
      batch.map((item) =>
        runSubmitPipeline({
          alias: item.alias,
          talkId: item.talkId,
          rawInput: item.rawInput,
        })
      )
    );
    for (const s of out) {
      submissions.push(s);
      usageLog.push(...s.usage);
      console.log(
        `  - @${s.alias} [${s.talkId}/${s.lang}] -> ${s.guard.guard_action} (${s.guard.latencyMs}ms)`
      );
    }
  }

  console.log('\n[2/6] Running Aggregator + Decisions API routing...');
  const hostSteer =
    'Prioritize practical latency trade-offs, JP/EN safety guardrails, and concrete weekend starter patterns.';
  const aggregation = await runAggregationAndDecisions({
    submissions,
    hostSteer,
  });
  usageLog.push(...aggregation.usage);
  console.log(
    `  -> Created ${aggregation.clusters.length} clusters, ${aggregation.emergingThemes.length} emerging themes`
  );

  // Add realistic host replies on top 2 stage_qa clusters
  let hostRepliesAdded = 0;
  for (const c of aggregation.clusters) {
    if (c.decision.route === 'stage_qa' && hostRepliesAdded < 2) {
      c.hostReply =
        hostRepliesAdded === 0
          ? 'Great question — we parallelize independent tool calls and stream partial UI state cards so perceived latency stays under 1s.'
          : 'Yes! Decisions API handles EN/JA code-switching natively; pair it with deterministic regex PII masking as a safety belt.';
      c.status = 'answered';
      hostRepliesAdded++;
    }
  }

  console.log('\n[3/6] Building initial Slide Deck + running real AI Edit-by-Prompt...');
  const initialSlides = buildSlidesFromClusters(
    aggregation.clusters,
    aggregation.emergingThemes,
    cfg,
    true
  );
  const aiInstruction =
    'Ensure Talk 2 Q&A slide has at most 3 crisp bilingual bullets and add a warm, inviting tone to the Konshinkai slide.';
  const aiEdited = await runAiEditSlides({
    slides: initialSlides,
    instruction: aiInstruction,
    eventConfig: cfg,
  });
  usageLog.push(aiEdited.usage);
  console.log(`  -> AI Slide Edit summary: ${aiEdited.summary}`);

  console.log('\n[4/6] Generating 3 Opt-In Personal Build Briefs + 2 Starter Demos...');
  const briefAliases = ['builder-07', 'shibuya-dev', 'kawaii-ops'];
  const briefs = [];
  for (let i = 0; i < briefAliases.length; i++) {
    const alias = briefAliases[i];
    const brief = await runPersonalBuildBrief({
      alias,
      consent: true,
      submissions,
      clusters: aggregation.clusters,
      eventConfig: cfg,
    });
    usageLog.push(brief.usage);
    if (i < 2) {
      const demo = await runStarterDemoGenerator({ brief });
      brief.starterDemo = demo;
      usageLog.push(demo.usage);
      console.log(`  - @${alias}: brief + starter demo (${demo.filename})`);
    } else {
      console.log(`  - @${alias}: brief generated`);
    }
    briefs.push(brief);
  }

  console.log('\n[5/6] Generating optional bilingual MC wrap-up audio (gemini-3.8-flash-tts)...');
  let mcAudio = undefined;
  let ttsAvailable = false;
  try {
    const script =
      'Konbanwa everyone! 皆さん今夜はありがとうございました！Grab a drink for konshinkai, check your opt-in Build Pack brief, and turn tonight’s signal into a weekend demo!';
    const tts = await runMcWrapupTts({ script, voice: 'Kore' });
    const pubDir = path.resolve(process.cwd(), 'public');
    fs.mkdirSync(pubDir, { recursive: true });
    const audioPath = path.join(pubDir, 'mc-wrapup.wav');
    fs.writeFileSync(audioPath, Buffer.from(tts.audioBase64, 'base64'));
    usageLog.push(tts.usage);
    ttsAvailable = true;
    mcAudio = {
      mimeType: tts.mimeType,
      publicUrl: '/mc-wrapup.wav',
      script: tts.script,
      model: tts.model,
    };
    console.log(`  -> Saved public/mc-wrapup.wav (${tts.usage.latencyMs}ms)`);
  } catch (err) {
    console.warn('  -> TTS skipped', err.status);
  }

  const allowedCount = submissions.filter((s) => s.guard.guard_action === 'allow').length;
  const maskedCount = submissions.filter((s) => s.guard.guard_action === 'mask_and_allow').length;
  const quarantinedCount = submissions.filter(
    (s) => s.guard.guard_action === 'quarantine_host_only'
  ).length;
  const guardLatencies = submissions.map((s) => s.guard.latencyMs);
  const avgGuardLatencyMs = Math.round(
    guardLatencies.reduce((a, b) => a + b, 0) / Math.max(1, guardLatencies.length)
  );
  const totalInputTokens = usageLog.reduce((a, u) => a + u.inputTokens, 0);
  const totalOutputTokens = usageLog.reduce((a, u) => a + u.outputTokens, 0);
  const totalThoughtTokens = usageLog.reduce((a, u) => a + u.thoughtTokens, 0);
  const totalEstimatedUsd = Number(
    usageLog.reduce((a, u) => a + u.estimatedUsd, 0).toFixed(5)
  );
  const modelsUsed = Array.from(new Set(usageLog.map((u) => u.model)));

  const snapshot = {
    eventConfig: cfg,
    submissions,
    aggregation,
    hostSteer,
    deck: {
      slides: aiEdited.slides.map((s) =>
        s.type === 'takeaway' ? { ...s, hasAudioWrapup: ttsAvailable } : s
      ),
      lastAiInstruction: `${aiInstruction} — ${aiEdited.summary}`,
      updatedAt: new Date().toISOString(),
      revision: 2,
    },
    briefs,
    mcAudio,
    metrics: {
      totalSubmissions: submissions.length,
      allowedCount,
      maskedCount,
      quarantinedCount,
      clusterCount: aggregation.clusters.length,
      slideCount: aiEdited.slides.length,
      briefCount: briefs.length,
      starterDemoCount: briefs.filter((b) => b.starterDemo).length,
      totalInputTokens,
      totalOutputTokens,
      totalThoughtTokens,
      totalEstimatedUsd,
      avgGuardLatencyMs,
      totalPipelineLatencyMs: Date.now() - pipelineStart,
      modelsUsed,
      runDate: new Date().toISOString(),
      ttsAvailable,
    },
    usageLog,
  };

  const outPath = path.resolve(process.cwd(), 'src/data/demo-snapshot.json');
  fs.writeFileSync(outPath, JSON.stringify(snapshot, null, 2));
  console.log('\n[6/6] Saved src/data/demo-snapshot.json!');
  console.log('METRICS:', JSON.stringify(snapshot.metrics, null, 2));
}

main().catch((err) => {
  console.error('Seed pipeline failed. Check network, models and quota.', err.status);
  process.exit(1);
});
