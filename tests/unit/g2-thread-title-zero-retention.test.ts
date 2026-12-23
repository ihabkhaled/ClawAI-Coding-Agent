import { afterEach, describe, expect, it } from 'vitest';

import { createThread } from '../../src/backend/thread-client';
import { zeroRetentionPosture } from '../../src/core/zero-retention-posture';
import { ZERO_RETENTION_OFF } from '../../src/core/zero-retention.constants';

import type { z } from 'zod';

type PostRequester = <T>(
  path: string,
  schema: z.ZodType<T>,
  options: { method: 'POST'; body: unknown },
) => Promise<T>;

const THREAD = { id: 'thread-1' };

function poster() {
  const bodies: unknown[] = [];
  const request: PostRequester = (_path, schema, options) => {
    bodies.push(options.body);
    return Promise.resolve(schema.parse(THREAD));
  };
  return { request, bodies };
}

afterEach(() => {
  zeroRetentionPosture.set(ZERO_RETENTION_OFF);
});

describe('a thread title never carries the start of a task under zero data retention', () => {
  const goal = '[reviewer] rewrite the payroll export so that salaries are hidden';

  it('sends the neutral title whatever a caller chose', async () => {
    zeroRetentionPosture.set({ active: true, source: 'setting' });
    const seat = poster();

    await createThread(seat.request, { title: goal, routingMode: 'AUTO' });

    expect(seat.bodies[0]).toMatchObject({ title: 'Private chat' });
    expect(JSON.stringify(seat.bodies[0])).not.toContain('payroll');
  });

  it('keeps the caller title when retention is off', async () => {
    const seat = poster();

    await createThread(seat.request, { title: goal, routingMode: 'AUTO' });

    expect(seat.bodies[0]).toMatchObject({ title: goal });
  });

  it('adds no title when none was given', async () => {
    const seat = poster();

    await createThread(seat.request, { routingMode: 'AUTO' });

    expect(seat.bodies[0]).not.toHaveProperty('title');
  });
});
