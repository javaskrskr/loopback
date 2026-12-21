# What ships in the demo

| Files | Origin and use | Reuse notes |
| --- | --- | --- |
| [Brand](src/components/Brand.tsx), [banner](src/components/Home.tsx) and [tour](src/components/Tour.tsx) | SVG curves, CSS and React illustrations in this repository | Covered by the project's [MIT license](LICENSE). The banner uses no downloaded reference graphics. |
| [Listening Lab](src/utils/rehearsal.ts), [screenshots](docs/media/), [preview](public/loopback-preview.jpg) and [favicon](public/favicon.svg) | Original practice deck drawn with PDF primitives, real public demo screens and artwork derived from the project's infinity curve | Project assets under MIT. The hosted walkthrough uses the sandbox, animated camera moves, on-screen captions and an original synthesized score. |
| [Seed questions](src/data/seed-inputs.json), [event settings](event.config.json), [audio rehearsal](src/utils/audioExamples.ts) | Example data and authored questions for a meetup rehearsal | Replace names, schedule and rehearsal answers for your own event. Do not imply endorsement by a referenced speaker or vendor. |
| [Recorded replay](src/data/demo-snapshot.json) | Synthetic inputs processed through the [seed script](scripts/run-seed-pipeline.mjs). Includes model output, usage data and edited starter scripts. | The entire file is public, even examples of filtered comments. Review generated code before running or redistributing it. |
| [Closing clip](public/mc-wrapup.wav) | Gemini-generated bilingual speech using the seed script's Kore voice setting | Synthetic audio. A new seed run can replace it and incur charges. Check the provider terms for the account used to generate replacements. |
| JavaScript, icons and PDF rendering | Installed from [locked packages](package-lock.json), including Lucide, React and PDF.js | Third-party components keep their own licenses. Retain applicable notices when distributing compiled bundles. |

The original event deck, screenshots of it and attendee lists are excluded from this release. Provide a PDF you have permission to present and distribute before sharing it with an audience. The project license covers project contributions. It does not grant rights to third-party decks, branding or dependencies.

Before updating the demo, inspect both JSON files, play the audio, and review exported starter code. Remove contact details and private links. Record the generator and any edits here. See [Gemini API terms](https://ai.google.dev/gemini-api/terms) for provider conditions.
