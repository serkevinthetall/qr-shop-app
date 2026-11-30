export type OdooRef = [number, string] | false;

export type Address = {
  id: string;
  name: string;
  phone: string | false;
  street: string | false;
  street2: string | false;
  city: string | false;
  zip: string | false;
  state_id: OdooRef;
  country_id: OdooRef;
  type?: string;
  parent_id: OdooRef;
  isDefault?: boolean;
};

export function isDeliveryChild(address: Address) {
  return Array.isArray(address.parent_id) && !!address.parent_id[0];
}

export function isBranchAddress(address: Address, mainAddress: Address | null) {
  if (!mainAddress) {
    return true;
  }

  return address.id !== mainAddress.id;
}

export function getAddressLabel(address: Address) {
  if (address.type === 'invoice') {
    return `${address.name} (Invoice)`;
  }

  if (address.type === 'other') {
    return `${address.name} (Other)`;
  }

  return isDeliveryChild(address) ? address.name : `${address.name} (Main)`;
}

/** Platform buyer addresses are all editable (including the default). */
export function canEditAddress(_address: Address, _mainAddress?: Address | null) {
  return true;
}

/** Platform stores township UUID in zip — never show that as a postal code. */
function isPlatformTownshipId(zip: string | false) {
  if (!zip || typeof zip !== 'string') return false;
  const v = zip.trim();
  return v.length > 12 || /^c[a-z0-9]{8,}$/i.test(v) || v.includes('-');
}

export type AddressState = {
  id: string;
  name: string;
  code?: string | false;
};

export type AddressMeta = {
  country_id: number;
  states: AddressState[];
};

export type CreateAddressPayload = {
  name: string;
  phone?: string;
  street: string;
  townshipId: string;
  isDefault?: boolean;
};

export function formatAddressLine(address: Address) {
  /** Platform `location` already includes street + township. */
  if (address.city) {
    return String(address.city);
  }
  const zip =
    address.zip && !isPlatformTownshipId(address.zip) ? String(address.zip) : '';
  return [address.street || '', address.street2 || '', zip].filter(Boolean).join(', ');
}

export function formatAddressMultiline(address: Address) {
  const lines: string[] = [];

  /** Platform `location` already includes street + township — avoid duplicating street. */
  if (address.city) {
    lines.push(String(address.city));
  } else {
    if (address.street) {
      lines.push(String(address.street));
    }
    if (address.street2) {
      lines.push(String(address.street2));
    }
    if (address.zip && !isPlatformTownshipId(address.zip)) {
      lines.push(String(address.zip));
    }
  }

  if (Array.isArray(address.state_id) && address.state_id[1]) {
    lines.push(String(address.state_id[1]));
  }

  return lines.join('\n');
}

export function formatAddressDetails(address: Address) {
  const zip =
    address.zip && !isPlatformTownshipId(address.zip) ? String(address.zip) : '';
  const lines = [
    address.name,
    address.phone ? String(address.phone) : '',
    address.street ? String(address.street) : '',
    address.street2 ? String(address.street2) : '',
    [address.city, zip].filter(Boolean).join(' '),
    Array.isArray(address.state_id) ? address.state_id[1] : '',
    Array.isArray(address.country_id) ? address.country_id[1] : '',
  ].filter(Boolean);

  return lines;
}

export function getMainAddress(addresses: Address[]) {
  return (
    addresses.find((address) => address.isDefault) ??
    addresses.find((address) => !Array.isArray(address.parent_id) || !address.parent_id[0]) ??
    null
  );
}

export function getDeliveryAddresses(addresses: Address[]) {
  if (!addresses.length) {
    return [];
  }

  const mainAddress = getMainAddress(addresses);
  const rest = addresses.filter((address) => !mainAddress || address.id !== mainAddress.id);

  return mainAddress ? [mainAddress, ...rest] : addresses;
}
