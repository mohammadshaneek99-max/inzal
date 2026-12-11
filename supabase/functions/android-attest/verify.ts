// Checks an Android hardware key attestation chain. Kept free of Supabase so it can be tested alone.
import 'npm:reflect-metadata@0.2.2'; // @peculiar/x509 needs it loaded first
import { AsnConvert } from 'npm:@peculiar/asn1-schema@3.1.0';
import {
  AttestationApplicationId, NonStandardKeyDescription, SecurityLevel, VerifiedBootState, id_ce_keyDescription,
} from 'npm:@peculiar/asn1-android@3.1.0';
import * as x509 from 'npm:@peculiar/x509@3.1.0';

export type Policy = {
  packageName: string;
  /** Lowercase hex SHA-256 digests of the app signing certificate(s) we accept. */
  signatureDigests: string[];
  /** DER of the trusted Google root public keys (SubjectPublicKeyInfo). */
  rootKeys: Uint8Array[];
  /** Lowercase hex serial numbers Google has revoked. */
  revokedSerials: Set<string>;
};

// The ASN.1 library hands back OCTET STRINGs as ArrayBuffer or as an OctetString wrapper.
function bytes(v: unknown): Uint8Array {
  if (v instanceof ArrayBuffer) return new Uint8Array(v);
  if (ArrayBuffer.isView(v)) return new Uint8Array(v.buffer, v.byteOffset, v.byteLength);
  const inner = (v as { buffer?: unknown } | null)?.buffer;
  if (inner instanceof ArrayBuffer) return new Uint8Array(inner);
  return new Uint8Array(0);
}
const hex = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
const sameBytes = (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.every((v, i) => v === b[i]);
const b64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const CLOCK_SLACK_MS = 5 * 60_000;
const serialKey = (s: string) => s.toLowerCase().replace(/^0+/, '');

export async function verifyAttestation(chainB64: string[], challenge: Uint8Array, policy: Policy): Promise<string | null> {
  if (!Array.isArray(chainB64) || chainB64.length < 2 || chainB64.length > 10) return 'chain_length';
  const certs = chainB64.map((c) => new x509.X509Certificate(b64(c)));

  // Every certificate is signed by the next one, and the last one is a Google root key.
  for (let i = 0; i < certs.length - 1; i++) {
    const ok = await certs[i].verify({ publicKey: await certs[i + 1].publicKey.export(), signatureOnly: true });
    if (!ok) return 'chain_signature';
  }
  const root = certs[certs.length - 1];
  if (!(await root.verify({ signatureOnly: true }))) return 'root_signature';
  const rootKey = new Uint8Array(root.publicKey.rawData);
  if (!policy.rootKeys.some((k) => sameBytes(k, rootKey))) return 'root_untrusted';
  if (certs.some((c) => policy.revokedSerials.has(serialKey(c.serialNumber)))) return 'revoked';
  // Every certificate in the chain must be inside its validity dates (5 minutes of clock slack).
  const now = Date.now();
  if (certs.some((c) => c.notBefore.getTime() > now + CLOCK_SLACK_MS || c.notAfter.getTime() < now - CLOCK_SLACK_MS)) return 'expired';

  // The attestation record sits in the leaf certificate.
  const ext = certs[0].getExtension(id_ce_keyDescription);
  if (!ext) return 'no_attestation';
  const desc = AsnConvert.parse(ext.value, NonStandardKeyDescription);
  if (desc.attestationSecurityLevel === SecurityLevel.software || desc.keymasterSecurityLevel === SecurityLevel.software) {
    return 'software_key';
  }
  if (!sameBytes(bytes(desc.attestationChallenge), challenge)) return 'challenge';

  const rot = desc.teeEnforced.findProperty('rootOfTrust');
  if (!rot || !rot.deviceLocked || rot.verifiedBootState !== VerifiedBootState.verified) return 'device_unlocked';

  const appIdRaw = desc.softwareEnforced.findProperty('attestationApplicationId')
    ?? desc.teeEnforced.findProperty('attestationApplicationId');
  if (!appIdRaw) return 'no_app_id';
  const appId = AsnConvert.parse(bytes(appIdRaw), AttestationApplicationId);
  const packages = appId.packageInfos.map((p) => new TextDecoder().decode(bytes(p.packageName)));
  if (packages.length !== 1 || packages[0] !== policy.packageName) return 'package';
  const digests = appId.signatureDigests.map((d) => hex(bytes(d)));
  if (!digests.some((d) => policy.signatureDigests.includes(d))) return 'signature';
  return null;
}
