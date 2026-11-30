import { apiRequest } from '@/services/api-client';
import { throwIfUnauthorized } from '@/services/auth-error';
import { getApiFallbackMessage } from '@/services/network-error';
import {
  platformErrorMessage,
  unwrapPlatformData,
} from '@/services/platform-envelope';

export type CustomerProfile = {
  id: string;
  name: string;
  email: string;
  phone: string;
  /** Unused on Platform — kept empty for older UI. */
  tags: string[];
};

type MePayload = {
  user?: {
    id: string;
    name?: string | null;
    email?: string | null;
    phone?: string | null;
  };
};

function mapProfile(user: NonNullable<MePayload['user']>): CustomerProfile {
  return {
    id: String(user.id),
    name: String(user.name || '').trim(),
    email: String(user.email || '').trim(),
    phone: String(user.phone || '').trim(),
    tags: [],
  };
}

export async function fetchCustomerProfile(token: string): Promise<CustomerProfile | null> {
  const { response, data } = await apiRequest<unknown>('/api/auth/me', { token });

  throwIfUnauthorized(response);
  if (!response.ok) {
    throw new Error(platformErrorMessage(data, getApiFallbackMessage('loadProfile')));
  }

  const payload = unwrapPlatformData<MePayload>(data);
  const user = payload?.user;
  if (!user) {
    return null;
  }

  return mapProfile(user);
}

export async function updateCustomerProfile(
  token: string,
  input: { name?: string; email?: string },
): Promise<CustomerProfile> {
  const body: Record<string, string> = {};
  if (input.name !== undefined) body.name = input.name.trim();
  if (input.email !== undefined) body.email = input.email.trim();

  const { response, data } = await apiRequest<unknown>('/api/auth/me', {
    method: 'PATCH',
    token,
    body,
  });

  throwIfUnauthorized(response);
  if (!response.ok) {
    throw new Error(platformErrorMessage(data, getApiFallbackMessage('updateProfile')));
  }

  const payload = unwrapPlatformData<MePayload>(data);
  const user = payload?.user;
  if (!user) {
    throw new Error(getApiFallbackMessage('updateProfile'));
  }

  return mapProfile(user);
}

export async function fetchPartnerTags(_token: string) {
  return [] as string[];
}
