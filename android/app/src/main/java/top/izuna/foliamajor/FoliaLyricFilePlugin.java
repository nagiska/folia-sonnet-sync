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
    @PluginMethod
    public void save(PluginCall call) {
        String name = call.getString("name");
        if (name == null || !name.endsWith(".fia") || name.contains("/") || name.contains("\\")
                || call.getString("content") == null) {
            call.reject("Invalid lyric file");
            return;
        }
        Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT)
            .addCategory(Intent.CATEGORY_OPENABLE)
            .setType("application/octet-stream")
            .putExtra(Intent.EXTRA_TITLE, name);
        try {
            startActivityForResult(call, intent, "documentCreated");
        } catch (RuntimeException error) {
            call.reject("Cannot open document picker");
        }
    }

    @ActivityCallback
    private void documentCreated(PluginCall call, ActivityResult result) {
        if (call == null) return;
        if (result.getResultCode() == Activity.RESULT_CANCELED) {
            finishSave(call, false);
            return;
        }
        Intent data = result.getData();
        Uri uri = data == null ? null : data.getData();
        if (result.getResultCode() != Activity.RESULT_OK || uri == null
                || !ContentResolver.SCHEME_CONTENT.equals(uri.getScheme())) {
            call.reject("Invalid document destination");
            return;
        }
        execute(() -> {
            try (OutputStream stream = getContext().getContentResolver().openOutputStream(uri, "w")) {
                if (stream == null) throw new IOException();
                stream.write(call.getString("content").getBytes(StandardCharsets.UTF_8));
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
