package expo.modules.applemusickit

import android.app.Activity
import android.content.Context
import android.content.Intent

private const val SDK_PACKAGE = "com.apple.android.sdk.authentication"

internal class SignInResult(val token: String?, val error: String?)

/**
 * Apple's MusicKit authentication library. Each app adds its own copy, so it is called by
 * reflection: apps without it still build.
 */
internal object AppleAuthSdk {
  fun isPresent(): Boolean {
    return try {
      sdkClass("AuthenticationFactory")
      true
    } catch (e: ClassNotFoundException) {
      false
    }
  }

  fun signInIntent(context: Context, developerToken: String): Intent {
    val builder = sdkClass("AuthenticationManager")
      .getMethod("createIntentBuilder", String::class.java)
      .invoke(manager(context), developerToken)
    return sdkClass("AuthIntentBuilder").getMethod("build").invoke(builder) as Intent
  }

  fun readResult(context: Context, resultCode: Int, data: Intent?): SignInResult {
    if (data == null) {
      // Leaving the sign-in screen with the system back gesture returns no data.
      return SignInResult(null, if (resultCode == Activity.RESULT_CANCELED) "USER_CANCELLED" else "UNKNOWN")
    }

    val result = sdkClass("AuthenticationManager")
      .getMethod("handleTokenResult", Intent::class.java)
      .invoke(manager(context), data)
    val resultClass = sdkClass("TokenResult")
    val error = resultClass.getMethod("getError").invoke(result) as Enum<*>?
    val token = resultClass.getMethod("getMusicUserToken").invoke(result) as String?

    if (error != null || token.isNullOrBlank()) {
      return SignInResult(null, error?.name ?: "UNKNOWN")
    }
    return SignInResult(token, null)
  }

  private fun manager(context: Context): Any? {
    return sdkClass("AuthenticationFactory")
      .getMethod("createAuthenticationManager", Context::class.java)
      .invoke(null, context)
  }

  private fun sdkClass(name: String): Class<*> = Class.forName("$SDK_PACKAGE.$name")
}
