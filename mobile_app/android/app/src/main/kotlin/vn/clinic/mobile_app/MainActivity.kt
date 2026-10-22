package vn.clinic.mobile_app

import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.Settings
import io.flutter.embedding.android.FlutterActivity
import io.flutter.embedding.engine.FlutterEngine
import io.flutter.plugin.common.MethodChannel

class MainActivity : FlutterActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        createNotificationChannel()
    }

    override fun configureFlutterEngine(flutterEngine: FlutterEngine) {
        super.configureFlutterEngine(flutterEngine)
        MethodChannel(flutterEngine.dartExecutor.binaryMessenger, SETTINGS_CHANNEL).setMethodCallHandler { call, result ->
            if (call.method == "openNotificationSettings") {
                openNotificationSettings()
                result.success(null)
            } else {
                result.notImplemented()
            }
        }
    }

    /// Kênh thông báo mức cao (hiện dạng heads-up, có âm thanh) cho thông báo đẩy FCM — trùng Firebase:AndroidChannelId ở server.
    private fun createNotificationChannel() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
        val channel = NotificationChannel(CHANNEL_ID, "Lượt khám & lịch hẹn", NotificationManager.IMPORTANCE_HIGH).apply {
            description = "Gọi số, sắp đến lượt, kết quả cận lâm sàng, nhắc tái khám"
        }
        getSystemService(NotificationManager::class.java).createNotificationChannel(channel)
    }

    /// Mở thẳng trang "Thông báo" của ứng dụng trong Cài đặt (Android 8+), máy cũ hơn mở trang thông tin ứng dụng.
    private fun openNotificationSettings() {
        val intent =
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, packageName)
            } else {
                Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.fromParts("package", packageName, null))
            }
        startActivity(intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
    }

    companion object {
        private const val CHANNEL_ID = "clinic_queue"
        private const val SETTINGS_CHANNEL = "vn.clinic/settings"
    }
}
