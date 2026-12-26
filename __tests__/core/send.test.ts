import { describe, expect, it, vi } from 'vitest';

import { parseEmail, parseHandle, parsePhone } from '@/core/address';
import type { Message, Person, Route } from '@/core/model';
import { handOffUrl, send, UnconfirmedError, type SendDeps } from '@/core/send';

const message: Message = { id: 'late', text: 'Late & sorry? 100%', emoji: '⏳' };
const person = (route: Route): Person => ({ id: 'p', name: 'Mina', color: 'mint', route, packIds: [] });
const userId = '7f0c2c5e-52f5-4a4f-9d6e-0f6d2f0f1a11';
const deps = (over: Partial<SendDeps> = {}): SendDeps => ({
  smsStyle: 'standard',
  openUrl: vi.fn(async () => true),
  sendTap: vi.fn(async () => undefined),
  ...over,
});

describe('handOffUrl', () => {
  it('uses the separator each platform expects for SMS', () => {
    const route = { channel: 'sms', phone: '+15550100' } as const;
    expect(handOffUrl(route, 'a b', 'apple')).toBe('sms:+15550100&body=a%20b');
    expect(handOffUrl(route, 'a b', 'standard')).toBe('sms:+15550100?body=a%20b');
  });

  it('escapes text so that it cannot add parameters', () => {
    const url = new URL(handOffUrl({ channel: 'whatsapp', phone: '+447700900123' }, 'a&b=c#d?', 'standard'));
    expect(url.pathname).toBe('/447700900123');
    expect([...url.searchParams]).toEqual([['text', 'a&b=c#d?']]);
  });

  it('keeps the @ in an email address', () => {
    expect(handOffUrl({ channel: 'email', email: 'a+b@x.co' }, 'Hi', 'standard')).toBe(
      'mailto:a%2Bb@x.co?subject=Hi&body=Hi',
    );
  });
});

describe('send', () => {
  it('reports a hand-off as handed off, never as sent', async () => {
    const d = deps();
    const result = await send(person({ channel: 'sms', phone: '+15550100' }), message, 'c1', d);
    expect(result).toEqual({ status: 'handed-off' });
    expect(d.openUrl).toHaveBeenCalledWith(
      `sms:+15550100?body=${encodeURIComponent('Late & sorry? 100% ⏳')}`,
    );
    expect(d.sendTap).not.toHaveBeenCalled();
  });

  it('names the missing app when nothing can open the link', async () => {
    const d = deps({ openUrl: () => Promise.reject(new Error('no activity')) });
    expect(await send(person({ channel: 'whatsapp', phone: '+15550100' }), message, 'c1', d)).toEqual({
      status: 'failed',
      reason: 'Could not open WhatsApp on this device.',
      unconfirmed: false,
    });
  });

  it('sends in-app taps through the backend', async () => {
    const d = deps();
    const to = person({ channel: 'tatap', userId, handle: 'mina' });
    expect(await send(to, message, 'c1', d)).toEqual({ status: 'sent' });
    expect(d.sendTap).toHaveBeenCalledWith({
      clientId: 'c1',
      recipientId: userId,
      body: message.text,
      emoji: '⏳',
    });
    expect(d.openUrl).not.toHaveBeenCalled();
  });

  it('turns backend errors and a missing backend into failures', async () => {
    const to = person({ channel: 'tatap', userId, handle: 'mina' });
    const failing = (error: Error) => send(to, message, 'c1', deps({ sendTap: () => Promise.reject(error) }));
    expect(await failing(new Error('No.'))).toEqual({ status: 'failed', reason: 'No.', unconfirmed: false });
    expect(await failing(new UnconfirmedError('Hm.'))).toEqual({ status: 'failed', reason: 'Hm.', unconfirmed: true });
    expect((await send(to, message, 'c1', deps({ sendTap: null }))).status).toBe('failed');
  });
});

describe('addresses', () => {
  it.each([
    ['+1 (555) 010-0199', '+15550100199'],
    ['0044 7700 900123', '+447700900123'],
    ['+44 (0)7700 900123', '+447700900123'],
    ['0044 (0) 7700 900123', '+447700900123'],
    ['(0)7700 900123', null],
    ['555 0100', null],
    ['+0123456789', null],
    ['+123456', null],
    ['+1234567890123456', null],
    ['', null],
    ['+1555abc0100', null],
  ])('parsePhone(%j) is %j', (input, expected) => expect(parsePhone(input)).toBe(expected));

  it.each([
    [' mina@example.com ', 'mina@example.com'],
    ['mina@example', null],
    ['a@b.co,c@d.co', null],
    ['a@b.co?bcc=c@d.co', null],
    ['', null],
  ])('parseEmail(%j) is %j', (input, expected) => expect(parseEmail(input)).toBe(expected));

  it.each([
    ['@Mina_1', 'mina_1'],
    ['ab', null],
    ['has space', null],
    ['a'.repeat(21), null],
  ])('parseHandle(%j) is %j', (input, expected) => expect(parseHandle(input)).toBe(expected));
});
