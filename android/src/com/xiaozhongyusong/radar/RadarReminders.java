package com.xiaozhongyusong.radar;

import android.Manifest;
import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.os.Build;
import java.time.Instant;

public final class RadarReminders extends BroadcastReceiver {
    private static final String CHANNEL = "daily_radar";
    private static final String ALARM = "com.xiaozhongyusong.radar.REMIND";
    private static final String ENABLED = "enabled";
    private static final String READ_DAY = "read_day";
    private static final String LAST_ALERT = "last_alert";
    private static final int NOTIFICATION_ID = 930;

    private static SharedPreferences state(Context context) {
        return context.getSharedPreferences("radar_reminders", Context.MODE_PRIVATE);
    }

    static boolean enabled(Context context) {
        return state(context).getBoolean(ENABLED, false);
    }

    static boolean readToday(Context context) {
        return ReminderPlan.day(Instant.now()).toString().equals(state(context).getString(READ_DAY, ""));
    }

    static void setEnabled(Context context, boolean enabled) {
        state(context).edit().putBoolean(ENABLED, enabled).apply();
        refresh(context);
    }

    static void recordRead(Context context, String displayedDay) {
        if (!ReminderPlan.day(Instant.now()).toString().equals(displayedDay) || readToday(context)) return;
        state(context).edit().putString(READ_DAY, displayedDay).apply();
        context.getSystemService(NotificationManager.class).cancel(NOTIFICATION_ID);
        refresh(context);
    }

    static boolean canNotify(Context context) {
        if (Build.VERSION.SDK_INT >= 33
                && context.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
            return false;
        }
        NotificationManager manager = context.getSystemService(NotificationManager.class);
        NotificationChannel channel = manager.getNotificationChannel(CHANNEL);
        return manager.areNotificationsEnabled()
            && (channel == null || channel.getImportance() != NotificationManager.IMPORTANCE_NONE);
    }

    static boolean canSchedule(Context context) {
        return Build.VERSION.SDK_INT < 31
            || context.getSystemService(AlarmManager.class).canScheduleExactAlarms();
    }

    private static PendingIntent alarmIntent(Context context) {
        Intent intent = new Intent(context, RadarReminders.class).setAction(ALARM);
        return PendingIntent.getBroadcast(context, 0, intent, PendingIntent.FLAG_IMMUTABLE);
    }

    private static PendingIntent openRadar(Context context) {
        Intent intent = new Intent(context, MainActivity.class).setAction(MainActivity.OPEN_DAILY);
        return PendingIntent.getActivity(context, 0, intent, PendingIntent.FLAG_IMMUTABLE);
    }

    static void refresh(Context context) {
        AlarmManager alarms = context.getSystemService(AlarmManager.class);
        PendingIntent alarm = alarmIntent(context);
        if (!enabled(context) || !canNotify(context) || !canSchedule(context)) {
            alarms.cancel(alarm);
            context.getSystemService(NotificationManager.class).cancel(NOTIFICATION_ID);
            return;
        }
        Instant now = Instant.now();
        Instant due = next(context, now);
        long trigger = Math.max(now.toEpochMilli() + 1000, due.toEpochMilli());
        try {
            alarms.setAlarmClock(new AlarmManager.AlarmClockInfo(trigger, openRadar(context)), alarm);
        } catch (SecurityException ignored) {
            // The user can revoke access while this call is in flight.
        }
    }

    private static Instant next(Context context, Instant now) {
        SharedPreferences prefs = state(context);
        return ReminderPlan.next(now, prefs.getString(READ_DAY, ""),
            Instant.ofEpochMilli(prefs.getLong(LAST_ALERT, 0L)));
    }

    @Override
    public void onReceive(Context context, Intent intent) {
        Instant now = Instant.now();
        if (ALARM.equals(intent.getAction()) && enabled(context) && canNotify(context)
                && canSchedule(context) && !next(context, now).isAfter(now)) {
            NotificationManager manager = context.getSystemService(NotificationManager.class);
            manager.createNotificationChannel(new NotificationChannel(CHANNEL, "查看今日日报", NotificationManager.IMPORTANCE_HIGH));
            Notification alert = new Notification.Builder(context, CHANNEL)
                .setSmallIcon(android.R.drawable.ic_popup_reminder)
                .setContentTitle("看看今天发现了什么")
                .setContentText("打开当天的个人信息雷达日报后，今天就不再提醒。")
                .setContentIntent(openRadar(context))
                .setAutoCancel(true)
                .setOnlyAlertOnce(false)
                .build();
            manager.notify(NOTIFICATION_ID, alert);
            state(context).edit().putLong(LAST_ALERT, now.toEpochMilli()).apply();
        }
        refresh(context);
    }
}
