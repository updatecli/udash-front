import { isAuthEnabled } from '@/composables/runtime'

// describeChangeError explains why a request changing something failed. what names the
// change, such as "acknowledge Bump dependency". A 401 offers to sign in only when this
// frontend has sign-in enabled and the reader is signed out; signing in again would only
// return the session the API just refused.
//
// The result is { text, signIn }: a control shows text inline, with a Sign in button
// when signIn is set, rather than leaving the page mid-click.
export function describeChangeError(failure, what, isAuthenticated) {
  const status = failure?.status

  if (!status) {
    return { text: `Could not ${what}: the Udash API could not be reached. Check your connection, then try again.` }
  }

  if (status === 401) {
    if (!isAuthEnabled) {
      return { text: `Could not ${what}: the Udash API wants somebody signed in, and sign-in is turned off in this frontend (AUTH_ENABLED).` }
    }
    if (isAuthenticated) {
      return { text: `Could not ${what}: the Udash API did not accept your session. Sign out, then sign in again.` }
    }
    return { text: `Sign in to ${what}.`, signIn: true }
  }

  if (status === 403) {
    return { text: `Your account is not allowed to ${what}.` }
  }

  const detail = failure.message && !failure.message.startsWith('HTTP error!') ? ` ${failure.message}` : ''
  return { text: `Could not ${what} (HTTP ${status}).${detail}` }
}
