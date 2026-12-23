import type { FeatureHost } from './feature-host.types';

/** The two parts of the host a fix run needs. */
export type FixRunHost = Pick<FeatureHost, 'coordinator' | 'workspaceScope'>;
