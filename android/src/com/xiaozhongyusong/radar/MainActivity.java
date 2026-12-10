package com.xiaozhongyusong.radar;

import android.Manifest;
import android.app.Activity;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.provider.Settings;
import android.view.Gravity;
import android.view.View;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.TextView;
import java.time.Instant;
import org.json.JSONTokener;

public final class MainActivity extends Activity {
    static final String OPEN_DAILY = "com.xiaozhongyusong.radar.OPEN_DAILY";
    private static final String START_URL = "https://xiaozhongyusong.github.io/personal-radar/";
    private static final int NOTIFICATION_REQUEST = 1;
    private static final long RETRY_LOAD_MS = 120_000L;
    private static final String READ_REPORT_DAY =
        "(document.querySelector('main')?.dataset.reportDay ?? "
        + "(document.querySelector('#content h2') ? "
        + "((document.getElementById('updated')?.textContent || '').match(/\\d{4}-\\d{2}-\\d{2}/)?.[0] || '') : ''))";

    private final Handler handler = new Handler(Looper.getMainLooper());
    private final Runnable inspectPage = this::checkVisibleDay;
    private WebView browser;
    private TextView status;
    private Button reminder;
    private boolean resumed;
    private long lastRefresh;

    @Override
    public void onCreate(Bundle saved) {
        super.onCreate(saved);
        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setBackgroundColor(Color.rgb(241, 245, 248));
        if (Build.VERSION.SDK_INT >= 35) {
            root.setOnApplyWindowInsetsListener((view, insets) -> {
                android.graphics.Insets bars = insets.getInsets(android.view.WindowInsets.Type.systemBars());
                view.setPadding(bars.left, bars.top, bars.right, bars.bottom);
                return insets;
            });
        }

        LinearLayout bar = new LinearLayout(this);
        bar.setGravity(Gravity.CENTER_VERTICAL);
        bar.setPadding(dp(14), dp(3), dp(10), dp(3));
        status = new TextView(this);
        status.setTextColor(Color.rgb(23, 55, 90));
        status.setTextSize(13);
        bar.addView(status, new LinearLayout.LayoutParams(0, -2, 1));
        Button refresh = new Button(this);
        refresh.setText("刷新");
        refresh.setOnClickListener(view -> loadToday());
        bar.addView(refresh);
        reminder = new Button(this);
        reminder.setOnClickListener(view -> changeReminder());
        bar.addView(reminder);
        root.addView(bar);

        browser = new WebView(this);
        browser.getSettings().setJavaScriptEnabled(true);
        browser.getSettings().setDomStorageEnabled(true);
        browser.getSettings().setAllowFileAccess(false);
        browser.getSettings().setAllowContentAccess(false);
        browser.getSettings().setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        browser.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                if (!request.isForMainFrame() || isRadar(request.getUrl())) return false;
                Uri uri = request.getUrl();
                if ("https".equals(uri.getScheme()) || "http".equals(uri.getScheme())) {
                    try {
                        startActivity(new Intent(Intent.ACTION_VIEW, uri));
                    } catch (android.content.ActivityNotFoundException ignored) {
                        status.setText("未找到可打开原文的浏览器");
                    }
                }
                return true;
            }
        });
        root.addView(browser, new LinearLayout.LayoutParams(-1, 0, 1));
        setContentView(root);
        loadToday();
    }

    private int dp(int n) {
        return Math.round(n * getResources().getDisplayMetrics().density);
    }

    private static boolean isRadar(Uri uri) {
        if (uri == null || !"https".equals(uri.getScheme())
                || !"xiaozhongyusong.github.io".equals(uri.getHost())) return false;
        String path = uri.getPath();
        return "/personal-radar/".equals(path) || "/personal-radar/index.html".equals(path);
    }

    private void loadToday() {
        lastRefresh = android.os.SystemClock.elapsedRealtime();
        browser.loadUrl(START_URL);
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        if (OPEN_DAILY.equals(intent.getAction())) loadToday();
    }

    @Override
    protected void onResume() {
        super.onResume();
        resumed = true;
        RadarReminders.refresh(this);
        updateStatus();
        handler.post(inspectPage);
    }

    @Override
    protected void onPause() {
        resumed = false;
        handler.removeCallbacks(inspectPage);
        super.onPause();
    }

    @Override
    protected void onDestroy() {
        if (browser.getParent() instanceof android.view.ViewGroup) {
            ((android.view.ViewGroup) browser.getParent()).removeView(browser);
        }
        browser.destroy();
        super.onDestroy();
    }

    private void checkVisibleDay() {
        if (!resumed) return;
        if (hasWindowFocus() && browser.getUrl() != null && isRadar(Uri.parse(browser.getUrl()))) {
            browser.evaluateJavascript(READ_REPORT_DAY, result -> {
                if (!resumed || !hasWindowFocus() || browser.getUrl() == null
                        || !isRadar(Uri.parse(browser.getUrl()))) return;
                try {
                    Object day = new JSONTokener(result).nextValue();
                    if (day instanceof String && ReminderPlan.day(Instant.now()).toString().equals(day)) {
                        RadarReminders.recordRead(this, (String) day);
                        updateStatus();
                    } else if (!RadarReminders.readToday(this)
                            && android.os.SystemClock.elapsedRealtime() - lastRefresh > RETRY_LOAD_MS) {
                        loadToday();
                    }
                } catch (org.json.JSONException | NullPointerException ignored) {
                    // A navigation may destroy the evaluated document while it is loading.
                }
            });
        }
        handler.postDelayed(inspectPage, 1500);
    }

    private void updateStatus() {
        boolean enabled = RadarReminders.enabled(this);
        boolean ready = RadarReminders.canNotify(this) && RadarReminders.canSchedule(this);
        reminder.setText(!enabled ? "开启提醒" : ready ? "关闭提醒" : "完成权限");
        String read = RadarReminders.readToday(this) ? "今天已读" : "今日日报未读";
        status.setText(read + "\n" + (enabled && ready ? "09:30 起 · 未读每 5 分钟" : enabled ? "等待提醒权限" : "提醒未开启"));
    }

    private void changeReminder() {
        if (RadarReminders.enabled(this) && RadarReminders.canNotify(this) && RadarReminders.canSchedule(this)) {
            RadarReminders.setEnabled(this, false);
        } else {
            RadarReminders.setEnabled(this, true);
            if (!RadarReminders.canNotify(this)) {
                boolean asked = getPreferences(MODE_PRIVATE).getBoolean("asked_notifications", false);
                if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS)
                        != PackageManager.PERMISSION_GRANTED && (!asked || shouldShowRequestPermissionRationale(Manifest.permission.POST_NOTIFICATIONS))) {
                    getPreferences(MODE_PRIVATE).edit().putBoolean("asked_notifications", true).apply();
                    requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, NOTIFICATION_REQUEST);
                } else {
                    startActivity(new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS)
                        .putExtra(Settings.EXTRA_APP_PACKAGE, getPackageName()));
                }
            } else {
                requestExactAlarmIfNeeded();
            }
        }
        updateStatus();
    }

    private void requestExactAlarmIfNeeded() {
        if (Build.VERSION.SDK_INT >= 31 && !RadarReminders.canSchedule(this)) {
            startActivity(new Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM,
                Uri.fromParts("package", getPackageName(), null)));
        }
    }

    @Override
    public void onRequestPermissionsResult(int request, String[] permissions, int[] grants) {
        super.onRequestPermissionsResult(request, permissions, grants);
        if (request == NOTIFICATION_REQUEST && RadarReminders.canNotify(this)) {
            requestExactAlarmIfNeeded();
            RadarReminders.refresh(this);
        }
        updateStatus();
    }
}
