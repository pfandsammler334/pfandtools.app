package de.pfandsammler334.tools;

import android.app.Activity;
import android.app.AlertDialog;
import android.app.DownloadManager;
import android.content.Context;
import android.content.SharedPreferences;
import android.net.ConnectivityManager;
import android.net.NetworkInfo;
import android.net.Uri;
import android.os.Environment;
import android.os.Handler;
import android.os.Looper;
import android.widget.Toast;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/** Checks the latest stable GitHub Release and asks before downloading an APK. */
final class AndroidUpdateChecker implements AutoCloseable {
    private static final String API_URL =
            "https://api.github.com/repos/pfandsammler334/pfandtools.app/releases/latest";
    private static final String DOWNLOAD_HOST = "github.com";
    private static final String PREFERENCES = "ps334_android_updates";
    private static final long CHECK_INTERVAL_MS = 24L * 60L * 60L * 1000L;
    private static final long SNOOZE_INTERVAL_MS = 24L * 60L * 60L * 1000L;
    private static final int MAX_RESPONSE_BYTES = 1024 * 1024;

    private final Activity activity;
    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private final ExecutorService executor = Executors.newSingleThreadExecutor();
    private volatile boolean closed;

    AndroidUpdateChecker(Activity activity) {
        this.activity = activity;
    }

    void checkForUpdatesAtStartup() {
        if (closed || !hasNetworkConnection()) return;

        SharedPreferences preferences =
                activity.getSharedPreferences(PREFERENCES, Context.MODE_PRIVATE);
        long lastCheck = preferences.getLong("last_successful_check", 0L);
        if (System.currentTimeMillis() - lastCheck < CHECK_INTERVAL_MS) return;

        try {
            executor.execute(() -> {
                try {
                    Update update = fetchLatestUpdate();
                    preferences.edit()
                            .putLong("last_successful_check", System.currentTimeMillis())
                            .apply();
                    if (update == null || isSnoozed(preferences, update.latestVersion)) return;
                    mainHandler.post(() -> showUpdatePrompt(preferences, update));
                } catch (Exception ignored) {
                    // Network and GitHub API failures should not interrupt app startup.
                }
            });
        } catch (RuntimeException ignored) {
            // The Activity may be closing while its first page is loading.
        }
    }

    private boolean hasNetworkConnection() {
        ConnectivityManager manager =
                (ConnectivityManager) activity.getSystemService(Context.CONNECTIVITY_SERVICE);
        if (manager == null) return false;
        NetworkInfo network = manager.getActiveNetworkInfo();
        return network != null && network.isConnected();
    }

    private Update fetchLatestUpdate() throws IOException {
        HttpURLConnection connection = null;
        try {
            connection = (HttpURLConnection) new URL(API_URL).openConnection();
            connection.setRequestMethod("GET");
            connection.setConnectTimeout(8000);
            connection.setReadTimeout(10000);
            connection.setUseCaches(false);
            connection.setRequestProperty("Accept", "application/vnd.github+json");
            connection.setRequestProperty("User-Agent", "PS334-Tools-Android");

            int status = connection.getResponseCode();
            if (status == HttpURLConnection.HTTP_NOT_FOUND
                    || status == HttpURLConnection.HTTP_FORBIDDEN
                    || status == 429) {
                return null;
            }
            if (status != HttpURLConnection.HTTP_OK) {
                throw new IOException("GitHub update API returned HTTP " + status);
            }

            String body;
            try (InputStream input = connection.getInputStream();
                 ByteArrayOutputStream output = new ByteArrayOutputStream()) {
                byte[] buffer = new byte[8192];
                int count;
                int total = 0;
                while ((count = input.read(buffer)) != -1) {
                    total += count;
                    if (total > MAX_RESPONSE_BYTES) {
                        throw new IOException("GitHub release response was too large");
                    }
                    output.write(buffer, 0, count);
                }
                body = output.toString(StandardCharsets.UTF_8.name());
            }

            JSONObject release = new JSONObject(body);
            if (release.optBoolean("draft") || release.optBoolean("prerelease")) return null;

            String tag = release.optString("tag_name", "");
            String latestVersion = stripPrefix(tag);
            String installedVersion = installedVersion();
            if (compareVersions(latestVersion, installedVersion) <= 0) return null;

            String expectedAssetName = "PS334-Tools-Android-v" + latestVersion + ".apk";
            JSONArray assets = release.optJSONArray("assets");
            if (assets == null) return null;

            for (int i = 0; i < assets.length(); i++) {
                JSONObject asset = assets.optJSONObject(i);
                if (asset == null || !expectedAssetName.equals(asset.optString("name"))) continue;

                String url = asset.optString("browser_download_url", "");
                if (!isTrustedReleaseUrl(url, tag, expectedAssetName)) return null;
                return new Update(
                        installedVersion,
                        latestVersion,
                        expectedAssetName,
                        url,
                        asset.optLong("size", 0L)
                );
            }
            return null;
        } catch (org.json.JSONException exception) {
            throw new IOException("Could not read GitHub release metadata", exception);
        } finally {
            if (connection != null) connection.disconnect();
        }
    }

    private String installedVersion() throws IOException {
        try {
            return stripPrefix(activity.getPackageManager()
                    .getPackageInfo(activity.getPackageName(), 0).versionName);
        } catch (Exception exception) {
            throw new IOException("Could not read installed app version", exception);
        }
    }

    private boolean isTrustedReleaseUrl(String rawUrl, String tag, String assetName) {
        Uri uri = Uri.parse(rawUrl);
        String path = uri.getPath();
        String expectedPath =
                "/pfandsammler334/pfandtools.app/releases/download/" + tag + "/" + assetName;
        return "https".equalsIgnoreCase(uri.getScheme())
                && DOWNLOAD_HOST.equalsIgnoreCase(uri.getHost())
                && expectedPath.equals(path);
    }

    private boolean isSnoozed(SharedPreferences preferences, String version) {
        return version.equals(preferences.getString("snoozed_version", ""))
                && preferences.getLong("snoozed_until", 0L) > System.currentTimeMillis();
    }

    private void showUpdatePrompt(SharedPreferences preferences, Update update) {
        if (closed || activity.isFinishing() || activity.isDestroyed()) return;

        String message = "PS334 Tools Android " + update.latestVersion
                + " is available (installed: " + update.installedVersion + ").";
        if (update.size > 0) {
            message += "\n\nDownload size: " + String.format("%.1f MB", update.size / 1048576.0);
        }
        message += "\n\nDownload now? Android will ask you to confirm the installation.";

        new AlertDialog.Builder(activity)
                .setTitle("Update available")
                .setMessage(message)
                .setPositiveButton("Download", (dialog, which) -> downloadUpdate(update))
                .setNegativeButton("Later", (dialog, which) -> snooze(preferences, update.latestVersion))
                .setOnCancelListener(dialog -> snooze(preferences, update.latestVersion))
                .show();
    }

    private void downloadUpdate(Update update) {
        if (closed || activity.isFinishing()) return;
        try {
            DownloadManager manager =
                    (DownloadManager) activity.getSystemService(Context.DOWNLOAD_SERVICE);
            if (manager == null) throw new IllegalStateException("Download service unavailable");

            DownloadManager.Request request =
                    new DownloadManager.Request(Uri.parse(update.downloadUrl));
            request.setTitle("PS334 Tools Android " + update.latestVersion);
            request.setDescription("Downloading the Android update");
            request.setMimeType("application/vnd.android.package-archive");
            request.setNotificationVisibility(
                    DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED);
            request.setAllowedOverRoaming(false);
            request.setDestinationInExternalPublicDir(
                    Environment.DIRECTORY_DOWNLOADS, update.assetName);
            manager.enqueue(request);
            Toast.makeText(
                    activity,
                    "Download started. Open the APK from Downloads to install it.",
                    Toast.LENGTH_LONG
            ).show();
        } catch (Exception exception) {
            Toast.makeText(activity, "The update download could not be started.", Toast.LENGTH_LONG)
                    .show();
        }
    }

    private void snooze(SharedPreferences preferences, String version) {
        preferences.edit()
                .putString("snoozed_version", version)
                .putLong("snoozed_until", System.currentTimeMillis() + SNOOZE_INTERVAL_MS)
                .apply();
    }

    private static String stripPrefix(String version) {
        if (version == null) return "";
        return version.trim().replaceFirst("^[vV]", "");
    }

    private static int compareVersions(String left, String right) {
        String[] a = numericVersionParts(left);
        String[] b = numericVersionParts(right);
        if (a == null || b == null) return 0;
        for (int i = 0; i < 3; i++) {
            long first = Long.parseLong(a[i]);
            long second = Long.parseLong(b[i]);
            if (first != second) return first > second ? 1 : -1;
        }
        return 0;
    }

    private static String[] numericVersionParts(String version) {
        if (version == null || !version.matches("\\d+(\\.\\d+){0,2}")) return null;
        String[] parts = version.split("\\.");
        String[] result = {"0", "0", "0"};
        System.arraycopy(parts, 0, result, 0, Math.min(parts.length, result.length));
        return result;
    }

    @Override
    public void close() {
        closed = true;
        executor.shutdownNow();
        mainHandler.removeCallbacksAndMessages(null);
    }

    private static final class Update {
        final String installedVersion;
        final String latestVersion;
        final String assetName;
        final String downloadUrl;
        final long size;

        Update(String installedVersion, String latestVersion, String assetName, String downloadUrl, long size) {
            this.installedVersion = installedVersion;
            this.latestVersion = latestVersion;
            this.assetName = assetName;
            this.downloadUrl = downloadUrl;
            this.size = size;
        }
    }
}
