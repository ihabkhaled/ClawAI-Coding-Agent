/**
 * The published desktop container image (`.github/workflows/desktop-image.yml`), pinned by digest.
 *
 * A user may name another local image in `clawAI.desktopUse.image`. Set both values
 * together. The digest is `ghcr.io/<owner>/clawai-desktop@sha256:...`; the source hash is what
 * `node scripts/desktop-release-gate.mjs image-hash` prints for the sources that image was built
 * from, so a change to `resources/desktop` cannot ship with the old image.
 */
export const DESKTOP_IMAGE = {
  reference:
    'ghcr.io/ihabkhaled/clawai-desktop@sha256:a8da675cd318c92050c034aad21ffc4dc13223c5c386006c501c4ec661d84018',
  sourceSha256: '75251ec79c190bfd7acdfdc001317f965c3c40a9524dde98a11acc0b2462a0f9',
};
