// A D2L (or other) calendar link the student chose to remember, so a later visit can re-fetch it
// with one tap instead of pasting it again. Kept only in this browser, scoped per signed-in account,
// and left out of the account export (the "secret:" key prefix is never copied by exportLocal).
import { readLocal, removeLocal, writeLocal, type LocalScope } from '../../lib/localData';

const KEY = 'secret:d2lFeedUrl';

export const readSavedFeedUrl = (scope: LocalScope): string | null => readLocal<string | null>(scope, KEY, null);

export const saveFeedUrl = (scope: LocalScope, url: string): void => writeLocal(scope, KEY, url);

export const forgetFeedUrl = (scope: LocalScope): void => removeLocal(scope, KEY);
