package com.manyitai.mobile;

import android.app.Activity;
import android.content.Intent;
import android.util.Base64;
import android.webkit.CookieManager;

import androidx.activity.result.ActivityResult;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;

@CapacitorPlugin(name = "ComicBrowser")
public class ComicBrowserPlugin extends Plugin {
    @PluginMethod
    public void open(PluginCall call) {
        String url = call.getString("url", "https://www.pixiv.net/");
        Intent intent = new Intent(getActivity(), ComicBrowserActivity.class);
        intent.putExtra("url", url);
        startActivityForResult(call, intent, "handleBrowserResult");
    }

    @ActivityCallback
    private void handleBrowserResult(PluginCall call, ActivityResult result) {
        if (call == null) return;
        if (result.getResultCode() != Activity.RESULT_OK || result.getData() == null) {
            call.reject("已取消网页扫描");
            return;
        }
        String raw = result.getData().getStringExtra("scanResult");
        try {
            JSONObject scan = new JSONObject(raw);
            JSObject response = new JSObject();
            response.put("pageUrl", scan.optString("pageUrl"));
            response.put("pageTitle", scan.optString("pageTitle"));
            response.put(
                "tags",
                new JSArray(
                    scan.optJSONArray("tags") != null
                        ? scan.optJSONArray("tags").toString()
                        : "[]"
                )
            );
            response.put("candidates", new JSArray(scan.optJSONArray("candidates").toString()));
            call.resolve(response);
        } catch (Exception error) {
            call.reject("网页扫描结果无法解析", error);
        }
    }

    @PluginMethod
    public void fetchImage(PluginCall call) {
        String imageUrl = call.getString("url");
        String pageUrl = call.getString("pageUrl", "");
        if (imageUrl == null) {
            call.reject("缺少图片地址");
            return;
        }
        new Thread(() -> {
            HttpURLConnection connection = null;
            try {
                URL url = new URL(imageUrl);
                connection = (HttpURLConnection) url.openConnection();
                connection.setConnectTimeout(15000);
                connection.setReadTimeout(30000);
                connection.setInstanceFollowRedirects(true);
                connection.setRequestProperty(
                    "User-Agent",
                    "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/131.0.0.0 Mobile Safari/537.36"
                );
                String cookies = CookieManager.getInstance().getCookie(imageUrl);
                if (cookies != null) connection.setRequestProperty("Cookie", cookies);
                if (url.getHost().endsWith("pximg.net")) {
                    connection.setRequestProperty("Referer", "https://www.pixiv.net/");
                } else if (!pageUrl.isEmpty()) {
                    connection.setRequestProperty("Referer", pageUrl);
                }
                int status = connection.getResponseCode();
                if (status < 200 || status >= 300) {
                    call.reject("网页图片下载失败：" + status);
                    return;
                }
                String mime = connection.getContentType();
                if (mime == null) mime = "image/jpeg";
                mime = mime.split(";")[0];
                InputStream stream = connection.getInputStream();
                ByteArrayOutputStream output = new ByteArrayOutputStream();
                byte[] buffer = new byte[16384];
                int total = 0;
                int read;
                while ((read = stream.read(buffer)) != -1) {
                    total += read;
                    if (total > 25 * 1024 * 1024) {
                        call.reject("网页图片超过 25 MB");
                        return;
                    }
                    output.write(buffer, 0, read);
                }
                JSObject response = new JSObject();
                response.put("mimeType", mime);
                response.put("base64", Base64.encodeToString(output.toByteArray(), Base64.NO_WRAP));
                call.resolve(response);
            } catch (Exception error) {
                call.reject("网页图片下载失败", error);
            } finally {
                if (connection != null) connection.disconnect();
            }
        }).start();
    }
}
