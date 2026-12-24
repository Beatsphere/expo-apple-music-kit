package expo.modules.applemusickit

import android.app.Activity
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import com.apple.android.sdk.authentication.AuthenticationFactory
import com.apple.android.sdk.authentication.TokenError
import com.apple.android.sdk.authentication.TokenResult
import expo.modules.kotlin.Promise
import expo.modules.kotlin.functions.Queues
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

private const val APPLE_MUSIC_PACKAGE = "com.apple.android.music"
private const val REQUEST_CODE_BASE = 0x4D00

// Process-wide, so a result left over from before a JS reload can't match a new attempt.
private var attempts = 0

private class Waiter(val promise: Promise, val tokenOnly: Boolean)

private class PendingAuth(val requestCode: Int, val waiters: List<Waiter>)

class ExpoAppleMusicKitModule : Module() {
  // Only touched on the main thread.
  private var pending: PendingAuth? = null

  override fun definition() = ModuleDefinition {
    Name("ExpoAppleMusicKit")

    AsyncFunction("isAvailable") {
      val context = appContext.reactContext ?: return@AsyncFunction false
      return@AsyncFunction isAppleMusicInstalled(context)
    }

    AsyncFunction("isAppleMusicAppInstalled") {
      val context = appContext.reactContext ?: return@AsyncFunction false
      return@AsyncFunction isAppleMusicInstalled(context)
    }

    AsyncFunction("requestAuthorization") { developerToken: String?, promise: Promise ->
      startAuth(developerToken, Waiter(promise, tokenOnly = false))
    }.runOnQueue(Queues.MAIN)

    AsyncFunction("getUserToken") { developerToken: String?, promise: Promise ->
      startAuth(developerToken, Waiter(promise, tokenOnly = true))
    }.runOnQueue(Queues.MAIN)

    AsyncFunction("getAuthorizationStatus") {
      // The Android SDK doesn't expose persistent auth status; return notDetermined.
      return@AsyncFunction "notDetermined"
    }

    AsyncFunction("signOut") {
      // No persisted session to clear on Android.
      return@AsyncFunction null
    }

    // An activity result launcher loses the result when the host activity is recreated; this event doesn't.
    OnActivityResult { activity, result ->
      val auth = pending
      if (auth != null && auth.requestCode == result.requestCode) {
        pending = null
        val token = parseResult(activity, result.resultCode, result.data)
        auth.waiters.forEach { settle(it, token) }
      }
    }
  }

  private fun startAuth(developerToken: String?, waiter: Waiter) {
    val promise = waiter.promise

    if (developerToken.isNullOrBlank()) {
      promise.reject("E_MISSING_DEVELOPER_TOKEN", "A developer token is required on Android", null)
      return
    }

    val activity = appContext.currentActivity
    if (activity == null) {
      promise.reject("E_NO_ACTIVITY", "No activity to show the Apple Music sign-in from", null)
      return
    }

    if (!isAppleMusicInstalled(activity)) {
      if (waiter.tokenOnly) {
        promise.reject("E_APPLE_MUSIC_NOT_INSTALLED", "Apple Music app is not installed", null)
      } else {
        promise.resolve(
          mapOf(
            "authorized" to false,
            "error" to "Apple Music app is not installed"
          )
        )
      }
      return
    }

    // A newer call replaces the open screen and takes over earlier callers,
    // so a result that never arrives can't block later sign-ins.
    val previous = pending
    val auth = PendingAuth(
      requestCode = REQUEST_CODE_BASE + (attempts++ and 0xFF),
      waiters = previous?.waiters.orEmpty() + waiter
    )
    pending = auth

    try {
      previous?.let { activity.finishActivity(it.requestCode) }
      val intent = AuthenticationFactory.createAuthenticationManager(activity)
        .createIntentBuilder(developerToken)
        .build()
      activity.startActivityForResult(intent, auth.requestCode)
    } catch (e: Exception) {
      pending = null
      auth.waiters.forEach { it.promise.reject("E_AUTH_LAUNCH_FAILED", e.message, e) }
    }
  }

  private fun parseResult(context: Context, resultCode: Int, data: Intent?): TokenResult {
    if (data == null) {
      // Leaving the sign-in screen with the system back gesture returns no data.
      val error = if (resultCode == Activity.RESULT_CANCELED) TokenError.USER_CANCELLED else TokenError.UNKNOWN
      return TokenResult(error)
    }
    return AuthenticationFactory.createAuthenticationManager(context).handleTokenResult(data)
  }

  private fun settle(waiter: Waiter, result: TokenResult) {
    val token = result.musicUserToken

    if (result.isError || token.isNullOrBlank()) {
      val error = result.error?.name ?: "UNKNOWN"
      if (waiter.tokenOnly) {
        waiter.promise.reject("E_AUTH_FAILED", error, null)
      } else {
        waiter.promise.resolve(
          mapOf(
            "authorized" to false,
            "error" to error
          )
        )
      }
      return
    }

    if (waiter.tokenOnly) {
      waiter.promise.resolve(token)
    } else {
      waiter.promise.resolve(
        mapOf(
          "authorized" to true,
          "userToken" to token
        )
      )
    }
  }

  private fun isAppleMusicInstalled(context: Context): Boolean {
    return try {
      if (Build.VERSION.SDK_INT >= 33) {
        context.packageManager.getPackageInfo(
          APPLE_MUSIC_PACKAGE,
          PackageManager.PackageInfoFlags.of(0)
        )
      } else {
        @Suppress("DEPRECATION")
        context.packageManager.getPackageInfo(APPLE_MUSIC_PACKAGE, 0)
      }
      true
    } catch (e: PackageManager.NameNotFoundException) {
      false
    }
  }
}
