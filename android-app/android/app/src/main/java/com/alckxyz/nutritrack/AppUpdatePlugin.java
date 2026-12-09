package com.alckxyz.nutritrack;

import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;

import androidx.core.content.FileProvider;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;

/**
 * Puente para la web: window.Capacitor.Plugins.AppUpdate
 *
 * getInfo() -> { versionCode, versionName, canInstall }
 * downloadAndInstall({ url }) descarga el APK nuevo y abre el instalador de Android.
 *   Si Android aún no deja instalar apps desde NutriTrack, abre esa opción de Ajustes
 *   y falla con el código "needs_permission" (el usuario la activa y vuelve a tocar Actualizar).
 *   Durante la descarga envía el evento "downloadProgress" con { percent }.
 * openUrl({ url }) abre un enlace en el navegador del teléfono.
 */
@CapacitorPlugin(name = "AppUpdate")
public class AppUpdatePlugin extends Plugin {

    private volatile boolean downloading = false;

    @PluginMethod
    public void getInfo(PluginCall call) {
        Context ctx = getContext();
        JSObject ret = new JSObject();
        try {
            PackageInfo info = ctx.getPackageManager().getPackageInfo(ctx.getPackageName(), 0);
            long code = Build.VERSION.SDK_INT >= Build.VERSION_CODES.P
                    ? info.getLongVersionCode()
                    : info.versionCode;
            ret.put("versionCode", code);
            ret.put("versionName", info.versionName);
        } catch (PackageManager.NameNotFoundException e) {
            call.reject("No se pudo leer la versión", e);
            return;
        }
        ret.put("canInstall", canInstall(ctx));
        call.resolve(ret);
    }

    @PluginMethod
    public void downloadAndInstall(PluginCall call) {
        String url = call.getString("url");
        if (url == null || !url.startsWith("https://")) {
            call.reject("Enlace de descarga no válido");
            return;
        }
        Context ctx = getContext();
        if (!canInstall(ctx)) {
            // Android 8+: hay que permitir "Instalar apps desconocidas" para NutriTrack una vez
            try {
                Intent settings = new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                        Uri.parse("package:" + ctx.getPackageName()));
                settings.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                ctx.startActivity(settings);
            } catch (Exception ignored) { }
            call.reject("Falta permiso para instalar", "needs_permission");
            return;
        }
        if (downloading) {
            call.reject("Ya se está descargando", "busy");
            return;
        }
        downloading = true;

        new Thread(() -> {
            File dir = new File(ctx.getCacheDir(), "updates");
            File apk = new File(dir, "NutriTrack.apk");
            HttpURLConnection conn = null;
            try {
                if (!dir.exists()) dir.mkdirs();
                if (apk.exists()) apk.delete();

                // GitHub redirige a su servidor de archivos (https -> https, se sigue solo)
                conn = (HttpURLConnection) new URL(url).openConnection();
                conn.setInstanceFollowRedirects(true);
                conn.setConnectTimeout(20000);
                conn.setReadTimeout(30000);
                int status = conn.getResponseCode();
                if (status != HttpURLConnection.HTTP_OK) {
                    throw new Exception("Respuesta del servidor: " + status);
                }
                long total = conn.getContentLengthLong();
                long done = 0;
                int lastPercent = -1;
                try (InputStream in = conn.getInputStream(); OutputStream out = new FileOutputStream(apk)) {
                    byte[] buf = new byte[64 * 1024];
                    int n;
                    while ((n = in.read(buf)) != -1) {
                        out.write(buf, 0, n);
                        done += n;
                        if (total > 0) {
                            int percent = (int) (done * 100 / total);
                            if (percent != lastPercent) {
                                lastPercent = percent;
                                JSObject p = new JSObject();
                                p.put("percent", percent);
                                notifyListeners("downloadProgress", p);
                            }
                        }
                    }
                }

                Uri uri = FileProvider.getUriForFile(ctx, ctx.getPackageName() + ".fileprovider", apk);
                Intent install = new Intent(Intent.ACTION_VIEW);
                install.setDataAndType(uri, "application/vnd.android.package-archive");
                install.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
                ctx.startActivity(install);
                call.resolve();
            } catch (Exception e) {
                call.reject("No se pudo descargar la actualización: " + e.getMessage(), "download_failed", e);
            } finally {
                if (conn != null) conn.disconnect();
                downloading = false;
            }
        }).start();
    }

    @PluginMethod
    public void openUrl(PluginCall call) {
        String url = call.getString("url");
        if (url == null || !url.startsWith("https://")) {
            call.reject("Enlace no válido");
            return;
        }
        try {
            Intent intent = new Intent(Intent.ACTION_VIEW, Uri.parse(url));
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(intent);
            call.resolve();
        } catch (Exception e) {
            call.reject("No se pudo abrir el enlace", e);
        }
    }

    private static boolean canInstall(Context ctx) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return true;
        return ctx.getPackageManager().canRequestPackageInstalls();
    }
}
