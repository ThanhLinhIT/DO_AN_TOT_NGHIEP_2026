package vn.clinic.mobile_app

import android.app.NotificationChannel
import android.app.NotificationManager
import android.os.Build
import android.os.Bundle
import io.flutter.embedding.android.FlutterActivity

class MainActivity : FlutterActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        createNotificationChannel()
    }

    /// Kênh thông báo mức cao (hiện dạng heads-up, có âm thanh) cho thông báo đẩy FCM — trùng Firebase:AndroidChannelId ở server.
    private fun createNotificationChannel() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
        val channel = NotificationChannel(CHANNEL_ID, "Lượt khám & lịch hẹn", NotificationManager.IMPORTANCE_HIGH).apply {
            description = "Gọi số, sắp đến lượt, kết quả cận lâm sàng, nhắc tái khám"
        }
        getSystemService(NotificationManager::class.java).createNotificationChannel(channel)
    }

    companion object {
        private const val CHANNEL_ID = "clinic_queue"
    }
}
