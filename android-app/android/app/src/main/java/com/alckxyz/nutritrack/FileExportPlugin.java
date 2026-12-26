package com.alckxyz.nutritrack;

import android.content.ClipData;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.MediaStore;

import androidx.annotation.RequiresApi;
import androidx.core.content.FileProvider;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;

/**
 * Puente para la web: window.Capacitor.Plugins.FileExport
 *
 * exportText({ filename, text }) -> { saved }
 *   Guarda el archivo en Descargas (Android 10 o superior, sin pedir permisos) y abre el
 *   menú de compartir. En Android 8 y 9 solo se comparte: "saved" es false.
 */
@CapacitorPlugin(name = "FileExport")
public class FileExportPlugin extends Plugin {

    private static final String MIME = "application/json";

    @PluginMethod
    public void exportText(PluginCall call) {
        String filename = call.getString("filename");
        String text = call.getString("text");
        if (filename == null || !filename.matches("[\\w-]+\\.json") || text == null) {
            call.reject("Archivo no válido");
            return;
        }
        Context ctx = getContext();
        byte[] bytes = text.getBytes(StandardCharsets.UTF_8);

        boolean saved = false;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            try {
                saveToDownloads(ctx, filename, bytes);
                saved = true;
            } catch (Exception ignored) { } // queda el menú de compartir
        }

        boolean shared = false;
        try {
            share(ctx, filename, bytes);
            shared = true;
        } catch (Exception e) {
            if (!saved) {
                call.reject("No se pudo exportar", e);
                return;
            }
        }
        JSObject ret = new JSObject();
        ret.put("saved", saved);
        ret.put("shared", shared);
        call.resolve(ret);
    }

    @RequiresApi(Build.VERSION_CODES.Q)
    private void saveToDownloads(Context ctx, String filename, byte[] bytes) throws IOException {
        ContentResolver resolver = ctx.getContentResolver();
        ContentValues values = new ContentValues();
        values.put(MediaStore.MediaColumns.DISPLAY_NAME, filename);
        values.put(MediaStore.MediaColumns.MIME_TYPE, MIME);
        values.put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS);
        // Si ya existe uno con ese nombre, Android le añade un número
        Uri uri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
        if (uri == null) throw new IOException("Sin acceso a Descargas");
        try (OutputStream out = resolver.openOutputStream(uri)) {
            if (out == null) throw new IOException("Sin acceso a Descargas");
            out.write(bytes);
        } catch (IOException e) {
            resolver.delete(uri, null, null); // no dejar un archivo a medias
            throw e;
        }
    }

    private void share(Context ctx, String filename, byte[] bytes) throws IOException {
        File dir = new File(ctx.getCacheDir(), "exports");
        if (!dir.exists() && !dir.mkdirs()) throw new IOException("Sin espacio temporal");
        File file = new File(dir, filename);
        try (OutputStream out = new FileOutputStream(file)) {
            out.write(bytes);
        }
        Uri uri = FileProvider.getUriForFile(ctx, ctx.getPackageName() + ".fileprovider", file);
        Intent send = new Intent(Intent.ACTION_SEND);
        send.setType(MIME);
        send.putExtra(Intent.EXTRA_STREAM, uri);
        send.setClipData(ClipData.newRawUri(filename, uri));
        send.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
        Intent chooser = Intent.createChooser(send, "Exportar datos de NutriTrack");
        chooser.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_GRANT_READ_URI_PERMISSION);
        ctx.startActivity(chooser);
    }
}
