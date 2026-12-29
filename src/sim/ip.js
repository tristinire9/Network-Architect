/** IPv4 arithmetic. Addresses are dotted strings outside this file and unsigned 32-bit numbers inside it. */

const OCTET = /^(0|[1-9]\d{0,2})$/;

/** @returns {number|null} unsigned 32-bit value, or null when malformed */
export function parseIp(text) {
  if (typeof text !== 'string') return null;
  const parts = text.split('.');
  if (parts.length !== 4) return null;
  let value = 0;
  for (const part of parts) {
    if (!OCTET.test(part) || Number(part) > 255) return null;
    value = value * 256 + Number(part);
  }
  return value;
}

export function formatIp(value) {
  return [24, 16, 8, 0].map((shift) => (value >>> shift) & 255).join('.');
}

export function isValidIp(text) {
  return parseIp(text) !== null;
}

/** Prefix length as an unsigned 32-bit mask. */
export function maskBits(prefix) {
  return prefix <= 0 ? 0 : (0xffffffff << (32 - Math.min(prefix, 32))) >>> 0;
}

/** Network address of `ip`, or null when malformed. */
export function networkOf(ip, prefix) {
  const value = parseIp(ip);
  return value === null ? null : formatIp((value & maskBits(prefix)) >>> 0);
}

export function broadcastOf(ip, prefix) {
  const value = parseIp(ip);
  return value === null ? null : formatIp((value | ~maskBits(prefix)) >>> 0);
}

export function inSubnet(ip, net, prefix) {
  const a = parseIp(ip);
  const b = parseIp(net);
  if (a === null || b === null) return false;
  const mask = maskBits(prefix);
  return ((a & mask) >>> 0) === ((b & mask) >>> 0);
}

export function maskFromPrefix(prefix) {
  return formatIp(maskBits(prefix));
}

/** @returns {number|null} null when the mask is malformed or not contiguous */
export function prefixFromMask(mask) {
  const value = parseIp(mask);
  if (value === null) return null;
  for (let prefix = 0; prefix <= 32; prefix += 1) if (maskBits(prefix) === value) return prefix;
  return null;
}

/** Addresses that can be given to hosts. A /31 has 2 (RFC 3021), a /32 has 1. */
export function usableHosts(prefix) {
  if (prefix >= 32) return 1;
  if (prefix === 31) return 2;
  return 2 ** (32 - prefix) - 2;
}

/** RFC 1918 private ranges. */
export function isPrivate(ip) {
  return inSubnet(ip, '10.0.0.0', 8) || inSubnet(ip, '172.16.0.0', 12) || inSubnet(ip, '192.168.0.0', 16);
}

/** @returns {{network:string, prefix:number}|null} host bits are cleared; a bare address counts as /32 */
export function parseCidr(text) {
  if (typeof text !== 'string') return null;
  const [ip, bits, extra] = text.trim().split('/');
  if (extra !== undefined || !isValidIp(ip)) return null;
  if (bits === undefined) return { network: ip, prefix: 32 };
  if (!/^\d{1,2}$/.test(bits) || Number(bits) > 32) return null;
  return { network: networkOf(ip, Number(bits)), prefix: Number(bits) };
}

/** True when the address is the network or broadcast address of its subnet, so no host may use it. */
export function isReservedHost(ip, prefix) {
  if (prefix >= 31) return false;
  return ip === networkOf(ip, prefix) || ip === broadcastOf(ip, prefix);
}

export function subnetsOverlap(netA, prefixA, netB, prefixB) {
  return inSubnet(netA, netB, Math.min(prefixA, prefixB));
}
