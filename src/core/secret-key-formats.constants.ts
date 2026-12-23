/**
 * The one list of credential formats that are unambiguous wherever they appear.
 *
 * Each of these encodes its own issuer, so a match is a leak regardless of what
 * it is assigned to or whether it is quoted. Two readers use it: the staged-diff
 * scan (`findStagedSecret`, which refuses a commit) and the prompt masker
 * (`redactText`, which hides the match before text reaches a model or a log).
 * They once held separate lists, and the masker, the one that guards the prompts,
 * was the shorter: a pasted npm, GitLab, Google, Stripe or SendGrid key went to
 * the model. A new format is added here, once, and `tests/unit/secret-key-formats.test.ts`
 * walks the whole list through both readers.
 *
 * The expressions carry no `g` flag; `globalSecretKeyFormats` builds the ones
 * that need it.
 */
export const SECRET_KEY_FORMATS: readonly RegExp[] = [
  // Any armored private key: RSA/EC/OPENSSH, `ENCRYPTED PRIVATE KEY` and the
  // PGP `PRIVATE KEY BLOCK` form the narrower list missed.
  /-----BEGIN [A-Z ]*PRIVATE KEY(?: BLOCK)?-----/u,
  /\bAKIA[0-9A-Z]{16}\b/u,
  /\bgh[pousr]_[A-Za-z0-9]{36,}\b/u,
  /\bxox[abprs]-[A-Za-z0-9-]{10,}/u,
  /\b(?:sk|rk)_live_[A-Za-z0-9]{16,}\b/u,
  // OpenAI (`sk-…`, `sk-proj-…`) and Anthropic (`sk-ant-…`) API keys. Forty
  // characters after the prefix keeps ordinary `sk-` identifiers out of a commit.
  /\bsk-[A-Za-z0-9_-]{40,}/u,
  /\bAIza[0-9A-Za-z_-]{35}\b/u,
  /\bgithub_pat_[A-Za-z0-9_]{22,}/u,
  /\bnpm_[A-Za-z0-9]{36,}/u,
  /\bglpat-[A-Za-z0-9_-]{20,}/u,
  /\bSG\.[A-Za-z0-9_-]{16,}\.[A-Za-z0-9_-]{16,}/u,
  /\bwhsec_[A-Za-z0-9]{20,}/u,
  /\bxapp-\d-[A-Za-z0-9-]{20,}/u,
  /\bya29\.[A-Za-z0-9_-]{20,}/u,
];

/**
 * Shapes the masker hides even though they are too common in source for a commit
 * to be refused on them: a short `sk-` or `ghp_` run. Hiding one too many in a
 * prompt costs nothing; refusing a commit on one would. Masking only.
 */
export const SECRET_KEY_MASK_ONLY_FORMATS: readonly RegExp[] = [
  /\b(?:sk-[A-Za-z0-9_-]{16,}|gh[pousr]_[A-Za-z0-9]{16,}|github_pat_[A-Za-z0-9_]{20,}|AKIA[0-9A-Z]{12,}|xox[abprs]-[A-Za-z0-9-]{10,})/u,
];

/** A global copy of each expression, for `String.replace`. */
export function globalSecretKeyFormats(): readonly RegExp[] {
  return [...SECRET_KEY_FORMATS, ...SECRET_KEY_MASK_ONLY_FORMATS].map(
    (pattern) => new RegExp(pattern.source, `${pattern.flags}g`),
  );
}
