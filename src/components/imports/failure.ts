import { isApiError } from '../../lib/api';

export interface Failure {
  title: string;
  message: string;
}

/**
 * A calm message for a failed read. `manual` is the sentence that points to the manual path,
 * which always works without the server.
 */
export function readFailure(err: unknown, opts: { title: string; offTitle: string; manual: string; signedIn: boolean }): Failure {
  if (isApiError(err)) {
    if (err.code === 'not_found') return { title: opts.offTitle, message: opts.manual };
    if (err.code === 'unauthorized' && !opts.signedIn) {
      return { title: 'This needs an account', message: `Sign in to have Juggle read it for you. ${opts.manual}` };
    }
    return { title: opts.title, message: `${err.message} ${opts.manual}` };
  }
  return { title: opts.title, message: opts.manual };
}
