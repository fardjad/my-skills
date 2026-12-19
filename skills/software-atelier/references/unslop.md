# Clean Human Prose (Unslop — Embedded in Atelier)

Apply these rules whenever authoring or updating any Atelier document, decision rationale, glossary entry, question, or plan.

## Process

1. Draft for clarity and concrete facts first.
2. Scan for the AI tells below and strip them out.
3. Self-audit: "What makes this read like generic AI output?" Rewrite those lines before calling `atelier upsert-page`.

## Rules for Atelier Writing

- **No em dashes (`—`).** Use periods, commas, or parentheses instead.
- **No inline-header bullet slop.** Avoid `**Why it exists:** ...` / `**How it is useful:** ...` repeated across every bullet. Write direct prose or short, natural paragraphs.
- **Sentence-case headings.** Write `## Chosen solution bet`, not `## Chosen Solution Bet`.
- **Plain words over AI vocabulary.** Cut *crucial, delve, enhance, fostering, interplay, intricate, landscape, pivotal, showcase, tapestry, testament, underscore, vibrant, serves as, stands as, boasts, features*. Use *is, has, uses, shows, helps*.
- **No negative parallelisms or rule-of-three padding.** Cut "It's not just X, it's Y." Use the natural number of items.
- **No superficial `-ing` tails.** Cut trailing "...highlighting...", "...ensuring...", "...fostering...". State the actual mechanism.
- **Minimal boldface.** Bold only when a reader genuinely needs to scan a key term; never bold every proper noun or acronym.
- **No filler or hedging.** "In order to" -> "To". "Due to the fact that" -> "Because". "It is important to note that" -> delete.
- **Straight quotes, no decorative emojis** in headings or bullets.
- **Be specific and direct.** Name the exact file, failure mode, command, or constraint instead of abstract summaries.
