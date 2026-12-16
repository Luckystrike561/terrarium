import type {
  AddConnection,
  ConnectionAuth,
  ConnectionKind,
  ConnectionProvider,
} from '../../../core/src/messages.js';
import { joinSshDestination } from '../../../core/src/sshDestination.js';

/** What the Connections form holds, as typed. */
export interface ConnectionFormValues {
  readonly label: string;
  readonly kind: ConnectionKind;
  readonly provider: ConnectionProvider;
  readonly host: string;
  readonly user: string;
  readonly port: string;
  readonly auth: ConnectionAuth;
  readonly password: string;
  readonly session: string;
  readonly isDefault: boolean;
}

/**
 * The connection the form describes, or the first thing wrong with it. Only a password login sends a password, and
 * only one typed: an edit whose server already holds one (`hasStoredPassword`) may leave it empty to keep it, while a
 * login switched to the SSH agent sends none, which makes the server forget it. A local connection is herdr's, on this
 * machine, so it carries no destination and no login.
 */
export function connectionInputFrom(
  values: ConnectionFormValues,
  hasStoredPassword: boolean,
): { input: Omit<AddConnection, 'type' | 'requestId'> } | { error: string } {
  const label = values.label.trim();
  if (!label) return { error: 'Give the connection a label' };
  const session = values.session.trim();
  if (values.kind === 'local') {
    return {
      input: {
        label,
        kind: 'local',
        provider: 'herdr',
        session: session || undefined,
        isDefault: values.isDefault,
      },
    };
  }
  const destination = joinSshDestination(values);
  if ('error' in destination) return destination;
  const isPasswordLogin = values.auth === 'password';
  if (isPasswordLogin && !values.password && !hasStoredPassword) {
    return { error: 'Enter the SSH password' };
  }
  return {
    input: {
      label,
      kind: 'ssh',
      provider: values.provider,
      target: destination.target,
      session: values.provider === 'herdr' && session ? session : undefined,
      auth: values.auth,
      password: isPasswordLogin && values.password ? values.password : undefined,
      isDefault: values.isDefault,
    },
  };
}
