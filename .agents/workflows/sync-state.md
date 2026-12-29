---
description: Audit recent git commits and update CURRENT_STATE.md in both English and Traditional Chinese
---

# ROLE: TECHNICAL DOCUMENTATION MAINTAINER

Synchronize `@[CURRENT_STATE.md]` with actual codebase progress using verifiable Git history.

## 1. Evidence Gathering
1. Run `git log -n 25 --oneline` (or inspect commits since the last tag in `@[CHANGELOG.md]`) to list completed features, refactors, and bug fixes.
2. Compare those completed changes against the target capability scope in `@[ARCHITECTURE.md]`.
3. Inspect target folders under `libs/` ONLY if a commit message is ambiguous about whether a capability is complete or still a scaffold.

## 2. Strict Update Rules
- **Evidence-Based Percentages**: Only increase a capability's completion `%` when concrete logic, transactions, or tests are verified in the commit history—never bump `%` for empty scaffolds.
- **Remove Resolved Gaps**: Update or remove outdated notes (e.g., if pagination or a specific guard was completed in recent commits, reflect that accurately).
- **Mandatory Bilingual Parity**: Update BOTH the `English Version` table and the `繁體中文版本（台灣）` table with identical percentages and accurately translated notes.
- **Minimal Diff**: Preserve the existing Markdown structure, status legend, and tone of `@[CURRENT_STATE.md]`.