import { Types } from 'mongoose';
import { deriveScopesForRoles, type CreateUserInput } from '../contracts/user.js';
import { conflict, isDuplicateKeyError } from '../lib/errors.js';
import { hashPassword } from '../lib/password.js';
import { User, type UserDoc } from '../models/user.js';

export interface UserDto {
  id: string;
  tenantId: string;
  email: string;
  displayName: string;
  roles: string[];
  scopes: string[];
  status: string;
  mfaEnabled: boolean;
  createdAt: string;
}

const toDto = (doc: UserDoc): UserDto => ({
  id: String(doc._id),
  tenantId: String(doc.tenantId),
  email: doc.email,
  displayName: doc.displayName,
  roles: doc.roles,
  scopes: doc.scopes,
  status: doc.status,
  mfaEnabled: doc.mfaEnabled,
  createdAt: new Date(doc.createdAt).toISOString(),
});

/**
 * Admin-provisioned account. Scopes are derived from roles server-side.
 * The user starts with email-OTP as second factor (no authenticator secret
 * is issued here); MFA enrollment for TOTP is a separate flow.
 */
export async function createUser(tenantId: string, input: CreateUserInput): Promise<UserDto> {
  const passwordHash = await hashPassword(input.password);
  try {
    const doc = await User.create({
      tenantId: new Types.ObjectId(tenantId),
      email: input.email,
      displayName: input.displayName,
      roles: input.roles,
      scopes: deriveScopesForRoles(input.roles),
      passwordHash,
      mfaEnabled: true,
      status: 'active',
    });
    return toDto(doc.toObject() as unknown as UserDoc);
  } catch (error) {
    if (isDuplicateKeyError(error)) {
      throw conflict('A user with this email already exists in this practice.');
    }
    throw error;
  }
}
