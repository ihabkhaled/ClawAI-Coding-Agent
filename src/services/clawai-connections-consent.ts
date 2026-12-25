import { reviewText } from '../core/approval-card';

import type {
  AgentConsentChoice,
  AgentInvokeResponse,
  AgentSource,
  AgentTool,
} from '../backend/clawai-connections-client.types';
import type { UserQuestionInput } from '../core/user-question';
import type { ClawAiConnectionPorts } from './clawai-connections.types';

/** What is shown of the redacted arguments; the server's preview is shorter, and a cut is always marked. */
const PREVIEW_CHARACTERS = 800; // invariant(display): the card stays readable in a narrow panel

export type ConsentVerdict = 'ALLOWED' | 'DENIED' | 'EXPIRED';

interface ConsentAsk {
  readonly source: Pick<AgentSource, 'name'>;
  readonly tool: Pick<AgentTool, 'name' | 'riskLevel'>;
  readonly consent: Pick<NonNullable<AgentInvokeResponse['consent']>, 'argsPreview' | 'options'>;
  readonly requestId: string;
}

type ConsentPorts = Pick<ClawAiConnectionPorts, 'ask' | 'decide' | 'labels' | 'conversationId'>;

interface OptionRow {
  readonly label: string;
  readonly description: string;
  readonly choice: AgentConsentChoice;
}

function optionRows(ask: ConsentAsk, ports: ConsentPorts): OptionRow[] {
  const { question } = ports.labels;
  const offered = ask.consent.options;
  const conversation = ports.conversationId?.();
  return [
    { label: question.allowOnce, description: question.allowOnceHelp, choice: 'ALLOW_ONCE' },
    ...(offered?.allowChat === true && conversation !== undefined
      ? [
          {
            label: question.allowChat,
            description: question.allowChatHelp,
            choice: 'ALLOW_CHAT' as const,
          },
        ]
      : []),
    // A destructive tool's "always" needs a second confirmation the card cannot give: not offered here.
    ...(offered?.always === true && !offered.alwaysNeedsConfirmation
      ? [
          {
            label: question.always,
            description: question.alwaysHelp,
            choice: 'ALWAYS_ALLOW' as const,
          },
        ]
      : []),
    { label: question.deny, description: question.denyHelp, choice: 'DENY' },
  ];
}

/**
 * Puts the server's consent question on the existing approval card and sends the answer back. A dismissed
 * card, a stopped run or a time-out is a "no" and is sent as one, so the server's question does not stay open.
 */
export async function askConsent(
  ask: ConsentAsk,
  ports: ConsentPorts,
  signal: AbortSignal,
): Promise<ConsentVerdict> {
  const rows = optionRows(ask, ports);
  const { question } = ports.labels;
  const full = reviewText(ask.consent.argsPreview);
  const preview = full.length > PREVIEW_CHARACTERS ? `${full.slice(0, PREVIEW_CHARACTERS)}…` : full;
  const input: UserQuestionInput = {
    header: question.header,
    question: question.text(
      ask.source.name,
      ask.tool.name,
      ports.labels.risk(ask.tool.riskLevel),
      preview,
    ),
    options: rows.map(({ label, description }) => ({ label, description })),
    allowOther: false,
  };
  const answer = await ports.ask(input, signal);
  const choice: AgentConsentChoice =
    answer.kind === 'option'
      ? (rows.find((row) => row.label === answer.label)?.choice ?? 'DENY')
      : 'DENY';
  try {
    await ports.decide(ask.requestId, choice, false);
  } catch {
    // The request ran out, was decided elsewhere or the server is gone: nothing may run on a guess.
    return 'EXPIRED';
  }
  return choice === 'DENY' ? 'DENIED' : 'ALLOWED';
}
