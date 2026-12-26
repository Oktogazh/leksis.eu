# ADR-0048 — No more certified corpora

- **Status:** **Accepted** on 2026-12-26; built.
- **Date:** 2026-12-26
- **Deciders:** Alan Kersaudy (`docs/plan/next-run.md`, section 13)
- **Amends:** ADR-0022 §9 and §10. Who may upload does not change.

## Context

Every plugin and corpus was "certified", always: only allowed accounts can upload, and what they upload has to respect the terms of use anyway. The word was a badge, a filter, a
sentence on each plugin's page, and the condition for a corpus to be played.

## Decision

1. The badge, the filter, the texts, the documentation and the condition are gone. The API no longer sends the field.
2. **Ordinary play draws from every corpus that is not a reference.** A private plugin's sentences stay in it, as before (ADR-0022 §9): what evaluates stays accessible.
3. The field `certified` stays in the documents already written, unread. New ones do not have it. Nothing is migrated.

## Consequences

- Nothing changes in what is played today: everything was certified.
- When others can publish, a plugin will be **approved before** it is published. That will be its own decision.
