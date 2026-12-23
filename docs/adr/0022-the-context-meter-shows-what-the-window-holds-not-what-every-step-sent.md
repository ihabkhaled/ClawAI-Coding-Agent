# 0022. The context meter shows what the window holds, not what every step sent

Status: accepted, 2026-12-23 (1.148.0).

Supplements [ADR 0012](0012-context-meter-reuses-the-compaction-budget.md).

## Why

- **Business:** a "Context full" warning that appears far too early makes people compact or restart for nothing.
- **Product:** a short run could look like 700,000 tokens ([CHANGELOG](../../CHANGELOG.md) 1.148.0).
- **Technical:** the panel added up what every step sent, and each step sends the whole conversation again, so the sum counted the same text many times.

## Decisions

1. **The meter shows what the model's window really holds.** The total sent is in the tooltip, labelled as what was sent.
2. **ADR 0012 still holds:** one budget, one threshold, `null` capacity means unknown, and with automatic routing there is no bar.
3. **The breakdown is a closed set** (`messages`, `answers`, `rest`).

## Consequences

- Tests: `tests/playwright/context-warning.e2e.ts`; feature page [context-meter](../wiki/features/context-meter.md).
