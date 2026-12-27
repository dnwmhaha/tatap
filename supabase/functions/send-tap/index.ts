// Deno entry point. Logic lives in handler.ts so that it can be unit tested.
import { withSupabase } from 'npm:@supabase/server@1';
import { handleSendTap, type PushRow } from './handler.ts';

declare const EdgeRuntime: { waitUntil(work: Promise<unknown>): void };

export default {
  fetch: withSupabase({ auth: 'user' }, (req, ctx) =>
    handleSendTap(req, {
      // ctx.supabase carries the caller's JWT, so send_tap() sees their auth.uid().
      async storeTap(input) {
        const { data, error } = await ctx.supabase.rpc('send_tap', {
          p_client_id: input.clientId,
          p_recipient: input.recipientId,
          p_body: input.body,
          p_emoji: input.emoji,
        });
        return error ? { error: error.message } : { id: data as string };
      },
      // The secret key is used only for the two push-token functions.
      async claimPush(tapId) {
        const { data, error } = await ctx.supabaseAdmin.rpc('claim_tap_push', { p_tap: tapId });
        if (error) throw new Error(error.message);
        return (data ?? []) as PushRow[];
      },
      async dropTokens(tokens) {
        const { error } = await ctx.supabaseAdmin.rpc('drop_push_tokens', { p_tokens: tokens });
        if (error) throw new Error(error.message);
      },
      fetch,
      background: (work) => EdgeRuntime.waitUntil(work),
      log: (message) => console.error(message),
    }),
  ),
};
