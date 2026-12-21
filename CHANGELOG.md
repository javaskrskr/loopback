# Release notes

## 1.1.0-beta.1

Loopback now ends a talk with a live Q&A overview. Try the recorded demo without a key, or connect your own PDF in rehearsal.

- Hosts can sign in with an allowlisted Google account, start a named room and issue guest passes. Existing organizer codes still work.
- The closing page shows grouped questions with suggested answers. Hosts present in English while guests can read Japanese. Compact screens page through the answers locally.
- Attendees can keep slide-linked notes, export their own PDF and opt into a Build Pack. Hosts can edit and export a private deck revision after the talk.
- The new homepage includes an animated infinity halo, a guided tour and a panel explaining the AI services. It respects reduced motion.
- A Docker image can be built locally. GitHub Actions checks Node 22, Node 24 and the container.

### Upgrading

Reinstall from the lockfile and rebuild. Keep the event ID and Redis configuration consistent across instances. Configure Google host sign-in and mail separately using [AI_STUDIO.md](AI_STUDIO.md). Cloud Run source builds now use the Dockerfile. Rehearse before switching revisions.

### Beta limits

The shared inbox retains the latest 200 submissions. Production delivery, queue recovery and large-event capacity need site-specific checks. The recorded answers are examples. No event deck, keys, hosted service or API credits are included.
