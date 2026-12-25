package expo.modules.applemusickit

import android.app.Activity
import android.content.Context
import android.content.pm.PackageManager
import android.os.Build
import expo.modules.kotlin.Promise
import expo.modules.kotlin.functions.Queues
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.lang.ref.WeakReference
import java.lang.reflect.InvocationTargetException

private const val APPLE_MUSIC_PACKAGE = "com.apple.android.music"
private const val REQUEST_CODE_BASE = 0x4D00

// Process-wide, so a result left over from before a JS reload can't match a new attempt.
private var attempts = 0

private class Waiter(val promise: Promise, val tokenOnly: Boolean)

private class PendingAuth(
  val requestCode: Int,
  val waiters: List<Waiter>,
  val activity: WeakReference<Activity>
)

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
        val signIn = try {
          AppleAuthSdk.readResult(activity, result.resultCode, result.data)
        } catch (e: Exception) {
          SignInResult(null, "UNKNOWN")
        }
        auth.waiters.forEach { settle(it, signIn) }
      }
    }
  }

  private fun startAuth(developerToken: String?, waiter: Waiter) {
    val promise = waiter.promise

    if (developerToken.isNullOrBlank()) {
      promise.reject("E_MISSING_DEVELOPER_TOKEN", "A developer token is required on Android", null)
      return
    }

    if (!AppleAuthSdk.isPresent()) {
      promise.reject(
        "E_ANDROID_SDK_MISSING",
        "Apple's MusicKit library is not in this build. Set androidMusicKitAar in the @beatsphere/expo-apple-music-kit config plugin and make a new build.",
        null
      )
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

    // Share a sign-in that is already open: a second one would cancel it.
    val previous = pending
    if (previous != null && previous.activity.get() === activity) {
      pending = PendingAuth(previous.requestCode, previous.waiters + waiter, previous.activity)
      return
    }

    // After the activity was recreated the old result may never arrive, so start again
    // and take over the earlier callers.
    val auth = PendingAuth(
      requestCode = REQUEST_CODE_BASE + (attempts++ and 0xFF),
      waiters = previous?.waiters.orEmpty() + waiter,
      activity = WeakReference(activity)
    )
    pending = auth

    try {
      previous?.let { activity.finishActivity(it.requestCode) }
      activity.startActivityForResult(AppleAuthSdk.signInIntent(activity, developerToken), auth.requestCode)
    } catch (e: Exception) {
      pending = null
      val cause = (e as? InvocationTargetException)?.targetException ?: e
      auth.waiters.forEach { it.promise.reject("E_AUTH_LAUNCH_FAILED", cause.message, cause) }
    }
  }

  private fun settle(waiter: Waiter, result: SignInResult) {
    val token = result.token

    if (token == null) {
      val error = result.error ?: "UNKNOWN"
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
