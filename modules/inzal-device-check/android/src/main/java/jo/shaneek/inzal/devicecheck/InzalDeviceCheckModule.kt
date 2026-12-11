package jo.shaneek.inzal.devicecheck

import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.security.KeyPairGenerator
import java.security.KeyStore
import java.security.spec.ECGenParameterSpec

/**
 * Android hardware key attestation. A throwaway key is made inside the phone's secure hardware
 * with the server's one-time challenge; the certificate chain Google's hardware signs proves to the
 * server that this is a real, locked phone running the genuine Inzal app (package and signature).
 */
class InzalDeviceCheckModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("InzalDeviceCheck")

    AsyncFunction("attestAsync") { challengeBase64: String ->
      val alias = "inzal-attest-${System.nanoTime()}"
      val store = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
      try {
        val spec = KeyGenParameterSpec.Builder(alias, KeyProperties.PURPOSE_SIGN)
          .setAlgorithmParameterSpec(ECGenParameterSpec("secp256r1"))
          .setDigests(KeyProperties.DIGEST_SHA256)
          .setAttestationChallenge(Base64.decode(challengeBase64, Base64.NO_WRAP))
          .build()
        KeyPairGenerator.getInstance(KeyProperties.KEY_ALGORITHM_EC, "AndroidKeyStore").apply {
          initialize(spec)
          generateKeyPair()
        }
        store.getCertificateChain(alias)?.map { Base64.encodeToString(it.encoded, Base64.NO_WRAP) } ?: emptyList()
      } catch (e: Exception) {
        emptyList<String>()
      } finally {
        if (store.containsAlias(alias)) store.deleteEntry(alias)
      }
    }
  }
}
