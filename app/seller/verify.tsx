import { Redirect } from 'expo-router';

/** Verification moved from the store to the person: old links land on the one screen. */
export default function SellerVerify() {
  return <Redirect href="/verify" />;
}
