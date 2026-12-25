/**
 * The published desktop container image (`.github/workflows/desktop-image.yml`), pinned by digest.
 *
 * Empty until an image is published: then a user must name a local image in
 * `clawAI.desktopUse.image`, and without one every call ends `IMAGE_NOT_SET`. Set both values
 * together. The digest is `ghcr.io/<owner>/clawai-desktop@sha256:...`; the source hash is what
 * `node scripts/desktop-release-gate.mjs image-hash` prints for the sources that image was built
 * from, so a change to `resources/desktop` cannot ship with the old image.
 */
export const DESKTOP_IMAGE = { reference: '', sourceSha256: '' };
