// What follows when an account's e-mail address changes, by its owner (account.ts) or an admin
// (members.ts): links and codes already sent to the old address stop, and the old address is
// told, so an owner who did not do it finds out.
import { db } from '../../db.js';
import { maskEmail } from '../../utils/email-login-code.js';
import { sendEmail } from '../../services/email.js';

/** The columns that let someone in through a message to the old address, emptied. */
export const NO_PENDING_SIGN_IN = {
  reset_token_hash: null,
  reset_token_expires: null,
  email_otp_hash: null,
  email_otp_expires_at: null
};

/** After the change is saved. Never fails: the change stands also when the e-mail does not go out. */
export async function tellOldAddress(userId: number, old: string | null, now: string | null): Promise<void> {
  if (!old) return;
  try {
    const user = (await db('users').where({ id: userId }).first('first_name', 'language')) as {
      first_name: string;
      language: string | null;
    };
    const to = now ? maskEmail(now) : null;
    const [subject, ...lines] =
      user.language === 'en'
        ? [
            'WhoareYou: your e-mail address was changed',
            `Hi ${user.first_name},`,
            to ? `You now sign in to WhoareYou with ${to}, not with this address.` : 'This address no longer signs in to WhoareYou.',
            "Wasn't this you or your household's administrator? Then tell the administrator at once."
          ]
        : [
            'WhoareYou: e-postadressen din er endret',
            `Hei ${user.first_name},`,
            to ? `Du logger nå inn i WhoareYou med ${to}, ikke med denne adressen.` : 'Denne adressen logger ikke lenger inn i WhoareYou.',
            'Var det ikke deg eller administratoren i husstanden? Si fra til administratoren med en gang.'
          ];
    await sendEmail({ to: old, subject, text: lines.join('\n\n'), html: undefined, attachments: undefined });
  } catch (err) {
    console.error('Could not tell the old address:', (err as Error).message);
  }
}
