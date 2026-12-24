import * as contract from './scenario-contract.mjs';
import * as cut from './scenario-cut.mjs';
import * as fallback from './scenario-fallback.mjs';
import * as resume from './scenario-resume.mjs';
import * as ssh from './scenario-ssh.mjs';
import * as subAgent from './scenario-sub-agent.mjs';
import * as usage from './scenario-usage.mjs';

export const scenarios = [contract, subAgent, resume, cut, fallback, usage, ssh];
