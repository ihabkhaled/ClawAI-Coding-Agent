import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { DesktopDriverChannel } from '../../src/infrastructure/desktop-driver-channel';

function fixture() {
  let text: (value: string) => void = () => undefined;
  let ended: () => void = () => undefined;
  const written: string[] = [];
  const end = vi.fn();
  const channel = new DesktopDriverChannel({
    write: (line) => {
      written.push(line);
    },
    onText: (listener) => {
      text = listener;
    },
    onEnd: (listener) => {
      ended = listener;
    },
    end,
  });
  const closed = vi.fn();
  channel.onClosed(closed);
  return {
    channel,
    closed,
    end,
    written,
    say: (value: string) => {
      text(value);
    },
    hangUp: () => {
      ended();
    },
  };
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('DesktopDriverChannel', () => {
  it('matches a reply that arrives in pieces to its request', async () => {
    const { channel, say, written } = fixture();
    const answer = channel.request('windows', {}, 1_000);
    expect(JSON.parse(written[0] ?? '')).toEqual({ id: 1, op: 'windows', args: {} });
    say('{"id":1,"ok":true,');
    say('"result":{"windows":[]}}\n');
    await expect(answer).resolves.toEqual({ windows: [] });
    channel.close();
  });

  it('turns a known driver code into a refusal and hides any other', async () => {
    const { channel, say } = fixture();
    const known = channel.request('click', {}, 1_000);
    say('{"id":1,"ok":false,"code":"SECRET_FIELD"}\n');
    await expect(known).rejects.toMatchObject({ code: 'SECRET_FIELD' });
    const unknown = channel.request('click', {}, 1_000);
    say('{"id":2,"ok":false,"code":"SOMETHING_ELSE"}\n');
    await expect(unknown).rejects.toMatchObject({ code: 'DRIVER_REFUSED' });
    channel.close();
  });

  it('sends a heartbeat every second until it is closed', () => {
    const { channel, written } = fixture();
    vi.advanceTimersByTime(3_000);
    expect(written.filter((line) => line.includes('"ping"'))).toHaveLength(3);
    channel.close();
    vi.advanceTimersByTime(3_000);
    expect(written).toHaveLength(3);
  });

  it('case 48: a driver that stops answering the heartbeat is cut off, with nothing asked', () => {
    const { channel, closed, say } = fixture();
    say('{"id":0,"ok":true,"result":{}}\n');
    vi.advanceTimersByTime(2_000);
    say('{"id":0,"ok":true,"result":{}}\n');
    vi.advanceTimersByTime(3_000);
    expect(closed).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1_000);
    expect(closed).toHaveBeenCalledOnce();
    channel.close();
  });

  it('waits for the first answer before it counts silence: the display is still starting', () => {
    const { channel, closed } = fixture();
    vi.advanceTimersByTime(20_000);
    expect(closed).not.toHaveBeenCalled();
    channel.close();
  });

  it('case 48: a hung driver is cut off when its time is up', async () => {
    const { channel, closed, end } = fixture();
    const answer = channel.request('windows', {}, 1_000);
    const failed = expect(answer).rejects.toThrow('gone');
    vi.advanceTimersByTime(1_000);
    await failed;
    expect(end).toHaveBeenCalledOnce();
    expect(closed).toHaveBeenCalledOnce();
  });

  it.each(['not json\n', '{"id":9,"ok":true,"result":1}\n', '{"id":1,"ok":true,"extra":1}\n'])(
    'cuts off a driver that says %j',
    async (line) => {
      const { channel, closed, say } = fixture();
      const answer = expect(channel.request('windows', {}, 1_000)).rejects.toThrow('gone');
      say(line);
      await answer;
      expect(closed).toHaveBeenCalledOnce();
    },
  );

  it('cuts off a driver that never ends its line', () => {
    const { closed, say } = fixture();
    say('x'.repeat(3_000_000));
    expect(closed).toHaveBeenCalledOnce();
  });

  it('refuses requests after the other side hung up, and tells a late listener', async () => {
    const { channel, hangUp } = fixture();
    hangUp();
    await expect(channel.request('windows', {}, 1_000)).rejects.toThrow('gone');
    const late = vi.fn();
    channel.onClosed(late);
    expect(late).toHaveBeenCalledOnce();
  });
});
