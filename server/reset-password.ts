import { resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { parsePassword, parseUsername } from '../src/app/core/domain/account';
import { AccountStore } from './db/account-store';
import { openDatabase } from './db/connection';

/** Reads a line without echoing it when stdin is a terminal; reads plainly when piped. */
function ask(question: string): Promise<string> {
  const input = process.stdin;
  if (!input.isTTY) {
    const lines = createInterface({ input });
    return new Promise((done) => lines.once('line', (line) => (lines.close(), done(line))));
  }
  process.stdout.write(question);
  input.setRawMode(true);
  input.resume();
  input.setEncoding('utf8');
  return new Promise((done, fail) => {
    let value = '';
    const onData = (chunk: string) => {
      for (const char of chunk) {
        if (char === '\r' || char === '\n') {
          input.setRawMode(false);
          input.pause();
          input.off('data', onData);
          process.stdout.write('\n');
          return done(value);
        }
        if (char === '\u0003') {
          input.setRawMode(false);
          return fail(new Error('Cancelled.'));
        }
        value = char === '\u007f' || char === '\b' ? value.slice(0, -1) : value + char;
      }
    };
    input.on('data', onData);
  });
}

async function main(): Promise<void> {
  const username = parseUsername(process.argv[2]);
  const first = await ask(`New password for ${username}: `);
  const password = parsePassword(first, username);
  if (process.stdin.isTTY && (await ask('Repeat the password: ')) !== first)
    throw new Error('The passwords did not match.');
  const db = openDatabase(resolve(process.env['TRIPS_DB'] ?? 'data/travel-planner.db'));
  try {
    if (!(await new AccountStore(db).resetPassword(username, password)))
      throw new Error(`No account is called "${username}".`);
    console.log(`Password changed for ${username}. Their other sessions were signed out.`);
  } finally {
    db.close();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
