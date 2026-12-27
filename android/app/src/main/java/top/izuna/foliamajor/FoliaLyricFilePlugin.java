package top.izuna.foliamajor;

import android.app.Activity;
import android.content.ContentResolver;
import android.content.Intent;
import android.net.Uri;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.IOException;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;

// WebView 无法通过 blob 链接另存歌词，只向用户在系统选择器中创建的文档写入。
@CapacitorPlugin(name = "FoliaLyricFile")
public class FoliaLyricFilePlugin extends Plugin {
    // Capacitor 会把未完成的调用参数写入 Activity 的 Bundle。歌词可能很大，仅在选择期间留在内存。
    private volatile String pendingLyrics;

    @PluginMethod
    public void save(PluginCall call) {
        if (pendingLyrics != null) {
            call.reject("A document picker is already open");
            return;
        }
        String name = call.getString("name");
        String content = call.getString("content");
        if (name == null || !name.endsWith(".fia") || name.contains("/") || name.contains("\\")
                || content == null) {
            call.reject("Invalid lyric file");
            return;
        }
        Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT)
            .addCategory(Intent.CATEGORY_OPENABLE)
            .setType("application/octet-stream")
            .putExtra(Intent.EXTRA_TITLE, name);
        pendingLyrics = content;
        call.getData().remove("content");
        try {
            startActivityForResult(call, intent, "documentCreated");
        } catch (RuntimeException error) {
            pendingLyrics = null;
            call.reject("Cannot open document picker");
        }
    }

    @ActivityCallback
    private void documentCreated(PluginCall call, ActivityResult result) {
        String content = pendingLyrics;
        pendingLyrics = null;
        if (call == null) return;
        if (result.getResultCode() == Activity.RESULT_CANCELED) {
            finishSave(call, false);
            return;
        }
        Intent data = result.getData();
        Uri uri = data == null ? null : data.getData();
        if (result.getResultCode() != Activity.RESULT_OK || uri == null || content == null
                || !ContentResolver.SCHEME_CONTENT.equals(uri.getScheme())) {
            call.reject("Invalid document destination");
            return;
        }
        execute(() -> {
            try (OutputStream stream = getContext().getContentResolver().openOutputStream(uri, "w")) {
                if (stream == null) throw new IOException();
                stream.write(content.getBytes(StandardCharsets.UTF_8));
            } catch (IOException | RuntimeException error) {
                call.reject("Cannot write lyric file");
                return;
            }
            finishSave(call, true);
        });
    }

    private void finishSave(PluginCall call, boolean saved) {
        JSObject result = new JSObject();
        result.put("saved", saved);
        call.resolve(result);
    }
}
