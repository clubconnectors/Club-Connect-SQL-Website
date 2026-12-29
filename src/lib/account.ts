import { AuthError } from '@supabase/supabase-js';
import { supabase, verifier } from './supabase';
import { AccountResult, ClubMembership, PermissionRole, User, UserRole } from '../types/auth';

const NOT_ALLOWED = 'Only @walchandsangli.ac.in email addresses are allowed';

const normalise = (email: string) => email.trim().toLowerCase();

const fail = (error: AuthError | { message: string }): AccountResult => {
  const code = 'code' in error ? error.code : undefined;
  const status = 'status' in error ? error.status : undefined;
  if (code === 'otp_expired') {
    // Supabase answers the same way for a wrong code and an expired one.
    return { success: false, code: 'INVALID_CODE', error: 'Invalid or expired verification code.' };
  }
  if (code === 'otp_disabled' || code === 'user_not_found') {
    return { success: false, code: 'USER_NOT_FOUND', error: 'No account found with this email.' };
  }
  if (code === 'over_email_send_rate_limit') {
    const seconds = /after (\d+) second/.exec(error.message)?.[1];
    return seconds
      ? { success: false, error: `Please wait ${seconds} seconds before asking for another code.` }
      : { success: false, code: 'RATE_LIMITED', error: 'Too many emails are being sent right now. Please try again later.' };
  }
  if (status === 429) {
    return { success: false, code: 'RATE_LIMITED', error: 'Too many attempts. Please try again in a few minutes.' };
  }
  if (code === 'invalid_credentials') return { success: false, error: 'Email or password is incorrect.' };
  if (code === 'email_not_confirmed') {
    return { success: false, error: 'Finish creating your account first, using the code sent to your email.' };
  }
  if (code === 'same_password') return { success: false, error: 'The new password must be different from the old one.' };
  if (code === 'weak_password') return { success: false, error: error.message };
  if (error.message.includes('Database error saving new user')) {
    return { success: false, error: NOT_ALLOWED };
  }
  return { success: false, error: error.message || 'Something went wrong. Please try again.' };
};

// ==================== EMAILED CODES ====================

/** Emails a 6-digit code. With createAccount, a new address gets an account once the code is entered. */
export const sendCode = async (email: string, createAccount = false): Promise<AccountResult> => {
  verified = null;
  const { error } = await verifier.auth.signInWithOtp({
    email: normalise(email),
    options: { shouldCreateUser: createAccount },
  });
  return error ? fail(error) : { success: true };
};

// A code works only once, so remember that it was accepted while the person finishes the form.
let verified: { email: string; code: string } | null = null;

export const verifyCode = async (email: string, code: string): Promise<AccountResult> => {
  const address = normalise(email);
  if (verified?.email === address && verified.code === code) return { success: true };
  const { error } = await verifier.auth.verifyOtp({ email: address, token: code, type: 'email' });
  if (error) return fail(error);
  verified = { email: address, code };
  return { success: true };
};

const endVerification = async () => {
  verified = null;
  await verifier.auth.signOut({ scope: 'local' });
};

/** Signs the page in with the account that was just verified. */
const adoptVerifiedSession = async (): Promise<AccountResult> => {
  const { data } = await verifier.auth.getSession();
  if (!data.session) return { success: false, error: 'Please log in again.' };
  const { error } = await supabase.auth.setSession(data.session);
  // The session now belongs to the page, so forget it here without ending it.
  verified = null;
  return error ? fail(error) : { success: true };
};

// ==================== SIGN IN ====================

export const signInWithPassword = async (email: string, password: string): Promise<AccountResult> => {
  const { error } = await supabase.auth.signInWithPassword({ email: normalise(email), password });
  return error ? fail(error) : { success: true };
};

/** Reads the email inside a Google credential. Only for a friendly message: Supabase checks it properly. */
const googleEmail = (credential: string): string => {
  try {
    const payload = credential.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    return normalise(JSON.parse(atob(payload)).email || '');
  } catch {
    return '';
  }
};

export const signInWithGoogle = async (credential: string): Promise<AccountResult> => {
  const allowed = await checkCanSignUp(googleEmail(credential));
  if (!allowed.success) return allowed;
  const { error } = await supabase.auth.signInWithIdToken({ provider: 'google', token: credential });
  return error ? fail(error) : { success: true };
};

export const signOut = async (): Promise<void> => {
  await supabase.auth.signOut({ scope: 'local' });
};

// ==================== SIGN UP ====================

/** College addresses, and a few others listed in the database. The database checks it again. */
export const checkCanSignUp = async (email: string): Promise<AccountResult> => {
  const { data, error } = await supabase.rpc('can_sign_up', { p_email: email });
  if (error) return fail(error);
  return data ? { success: true } : { success: false, error: NOT_ALLOWED };
};

const finishSignUp = async (password: string, name?: string): Promise<AccountResult> => {
  const { data, error } = await verifier.auth.updateUser({ password });
  // Trying the form again with the same password is fine.
  if (error && error.code !== 'same_password') return fail(error);
  const id = data.user?.id ?? (await verifier.auth.getUser()).data.user?.id;
  if (name?.trim() && id) {
    const { error: nameError } = await verifier.from('profiles').update({ name: name.trim() }).eq('id', id);
    if (nameError) return fail(nameError);
  }
  return adoptVerifiedSession();
};

export const signUp = async (email: string, password: string, name: string, code: string): Promise<AccountResult> => {
  const check = await verifyCode(email, code);
  return check.success ? finishSignUp(password, name) : check;
};

export const signUpWithGoogle = async (credential: string, password: string, name?: string): Promise<AccountResult> => {
  const allowed = await checkCanSignUp(googleEmail(credential));
  if (!allowed.success) return allowed;
  const { error } = await verifier.auth.signInWithIdToken({ provider: 'google', token: credential });
  return error ? fail(error) : finishSignUp(password, name);
};

// ==================== PASSWORDS ====================

/** Sets a new password after an emailed code, and signs the account out everywhere. */
export const resetPassword = async (email: string, code: string, password: string): Promise<AccountResult> => {
  const check = await verifyCode(email, code);
  if (!check.success) return check;
  const { error } = await verifier.auth.updateUser({ password });
  if (error) return fail(error);
  await verifier.auth.signOut({ scope: 'global' });
  await endVerification();
  return { success: true };
};

const currentEmail = async (): Promise<string> =>
  (await supabase.auth.getSession()).data.session?.user.email ?? '';

/** Checks the current password, then emails a code. */
export const startPasswordChange = async (currentPassword: string): Promise<AccountResult> => {
  const email = await currentEmail();
  const { error } = await verifier.auth.signInWithPassword({ email, password: currentPassword });
  if (error) {
    return error.code === 'invalid_credentials' ? { success: false, error: 'Current password is incorrect' } : fail(error);
  }
  await verifier.auth.signOut({ scope: 'local' });
  return sendCode(email);
};

export const finishPasswordChange = async (code: string, password: string): Promise<AccountResult> => {
  const check = await verifyCode(await currentEmail(), code);
  if (!check.success) return check;
  const { error } = await verifier.auth.updateUser({ password });
  if (error) return fail(error);
  // Changing the password ends every other session, so carry on with the one that changed it.
  return adoptVerifiedSession();
};

// ==================== DELETE ACCOUNT ====================

export const startAccountDeletion = async (): Promise<AccountResult> => sendCode(await currentEmail());

export const finishAccountDeletion = async (code: string): Promise<AccountResult> => {
  const check = await verifyCode(await currentEmail(), code);
  if (!check.success) return check;
  const { error } = await verifier.rpc('delete_my_account');
  if (error) return fail(error);
  await endVerification();
  return { success: true };
};

// ==================== PROFILE ====================

export interface AccountContext {
  user: User;
  memberships: ClubMembership[];
}

const OFFICER_KINDS: Record<string, string> = {
  president: 'president',
  secretary: 'club-secretary',
  treasurer: 'treasurer',
  advisor: 'advisor',
};

/** The signed-in person's profile, roles and current clubs. Null if the account no longer exists. */
export const loadAccount = async (): Promise<AccountContext | null> => {
  const { data, error } = await supabase.rpc('my_context');
  if (error) throw error;
  if (!data) return null;

  const memberships: ClubMembership[] = data.memberships.map((m: any) => {
    const kind = m.permission_role || m.role.toLowerCase();
    return {
      clubId: String(m.club_id),
      clubName: m.club_name,
      clubImage: m.club_image,
      clubSlug: m.club_slug || '',
      role: m.role,
      boardType: m.board_type,
      officerRole: kind in OFFICER_KINDS ? (kind as ClubMembership['officerRole']) : null,
      permissionRole: m.permission_role as PermissionRole,
      isCurrent: true,
      joinedAt: new Date(m.joined_at),
    };
  });
  const main = memberships.find((m) => OFFICER_KINDS[m.officerRole || ''] === data.role) || memberships[0];

  return {
    user: {
      id: data.id,
      email: data.email,
      name: data.name,
      role: data.role as UserRole,
      roles: data.roles as UserRole[],
      clubId: main?.clubId,
      clubName: main?.clubName,
      profileImage: data.profile_image,
      likedClubs: data.liked_clubs.map(String),
      createdAt: new Date(data.created_at),
      updatedAt: new Date(data.updated_at),
    },
    memberships,
  };
};
