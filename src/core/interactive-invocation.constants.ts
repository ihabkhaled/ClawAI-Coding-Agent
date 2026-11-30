/** Variables a CI system sets. A job with a pseudo terminal is still unattended. */
export const UNATTENDED_ENVIRONMENT_VARIABLES: readonly string[] = [
  'CI',
  'CONTINUOUS_INTEGRATION',
  'GITHUB_ACTIONS',
  'GITLAB_CI',
  'TF_BUILD',
  'JENKINS_URL',
  'BUILDKITE',
  'TEAMCITY_VERSION',
  'CODEBUILD_BUILD_ID',
];

/** Values that switch such a variable off. */
export const UNSET_ENVIRONMENT_VALUES: readonly string[] = ['', '0', 'false'];
