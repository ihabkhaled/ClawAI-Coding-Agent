/**
 * CodeLens stays off until a person turns it on; the acceptance criteria for
 * this entry point require it off by default. The real setting is read
 * through `ConfigurationService`, which this wave does not touch — see
 * `wiringNeeded` in the report that shipped this file.
 */
export const CODE_LENS_ENABLED_BY_DEFAULT = false;
