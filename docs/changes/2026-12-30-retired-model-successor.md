# A retired model moves to its replacement

Date: 2026-12-30. Asked by: the owner.

Before: a picked model missing from the list was kept and sending was refused until the person picked another.
After: when the missing pick is one its provider retired and the replacement is listed, the pick moves to the
replacement and a warning names both. Inline completion follows the same table. Any other missing pick behaves
as before.

Business: Ollama Cloud retires glm-5.2, kimi-k2.7-code, muse-spark-open, kimi-k2.6 and deepseek-v4-pro on
2027-01-07; a stored pick must not break the agent.
Product: one plain warning instead of a refusal.
Technical: `src/core/retired-models.ts` with a date gate, so nothing moves early. The table is a copy of the web
app's; a new retirement is added to both.
Alternative rejected: redirecting only on the server, which the agent's own refusal never reaches.
Cost note: the replacement can be priced differently from the retired model.
