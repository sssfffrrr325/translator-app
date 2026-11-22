package com.manyitai.mobile;

import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Color;
import android.graphics.Rect;
import android.util.Base64;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.android.gms.tasks.Task;
import com.google.android.gms.tasks.Tasks;
import com.google.mlkit.vision.common.InputImage;
import com.google.mlkit.vision.face.Face;
import com.google.mlkit.vision.face.FaceDetection;
import com.google.mlkit.vision.face.FaceDetector;
import com.google.mlkit.vision.face.FaceDetectorOptions;
import com.google.mlkit.vision.label.ImageLabel;
import com.google.mlkit.vision.label.ImageLabeler;
import com.google.mlkit.vision.label.ImageLabeling;
import com.google.mlkit.vision.label.defaults.ImageLabelerOptions;
import com.google.mlkit.vision.text.Text;
import com.google.mlkit.vision.text.TextRecognition;
import com.google.mlkit.vision.text.TextRecognizer;
import com.google.mlkit.vision.text.japanese.JapaneseTextRecognizerOptions;

import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

@CapacitorPlugin(name = "LocalOcr")
public class LocalOcrPlugin extends Plugin {
    private static final int OCR_UPSCALE_MAX_EDGE = 1600;
    private static final int OCR_MEDIUM_MAX_EDGE = 2400;

    private final ExecutorService bubbleExecutor =
        Executors.newSingleThreadExecutor();
    private BubbleDetector bubbleDetector;
    private final TextRecognizer recognizer = TextRecognition.getClient(
        new JapaneseTextRecognizerOptions.Builder().build()
    );
    private final ImageLabeler imageLabeler = ImageLabeling.getClient(
        new ImageLabelerOptions.Builder()
            .setConfidenceThreshold(0.45f)
            .build()
    );
    private final FaceDetector faceDetector = FaceDetection.getClient(
        new FaceDetectorOptions.Builder()
            .setPerformanceMode(FaceDetectorOptions.PERFORMANCE_MODE_FAST)
            .setLandmarkMode(FaceDetectorOptions.LANDMARK_MODE_NONE)
            .setContourMode(FaceDetectorOptions.CONTOUR_MODE_NONE)
            .setClassificationMode(FaceDetectorOptions.CLASSIFICATION_MODE_ALL)
            .setMinFaceSize(0.05f)
            .build()
    );

    @PluginMethod
    public void availability(PluginCall call) {
        JSObject result = new JSObject();
        result.put("available", true);
        result.put(
            "message",
            "本地日文 OCR、场景标签和人物脸部语境已就绪"
        );
        call.resolve(result);
    }

    @PluginMethod
    public void analyze(PluginCall call) {
        Bitmap bitmap = decodeBitmap(call);
        if (bitmap == null) return;
        Boolean preprocessingApplied = call.getBoolean(
            "preprocessingApplied",
            false
        );
        analyzeBitmap(
            call,
            bitmap,
            true,
            Boolean.TRUE.equals(preprocessingApplied)
        );
    }

    @PluginMethod
    public void analyzeVisual(PluginCall call) {
        Bitmap bitmap = decodeBitmap(call);
        if (bitmap == null) return;
        analyzeBitmap(call, bitmap, false, true);
    }

    @PluginMethod
    public void analyzeText(PluginCall call) {
        Bitmap bitmap = decodeBitmap(call);
        if (bitmap == null) return;
        Boolean preprocessingApplied = call.getBoolean(
            "preprocessingApplied",
            false
        );
        Bitmap ocrBitmap = Boolean.TRUE.equals(preprocessingApplied)
            ? bitmap
            : prepareOcrBitmap(bitmap);
        if (call.getBoolean("enhanceBubble", false)) {
            ocrBitmap = enhanceBubbleBitmap(ocrBitmap);
        }
        float coordinateScale =
            (float) ocrBitmap.getWidth() / Math.max(1, bitmap.getWidth());
        InputImage image = InputImage.fromBitmap(ocrBitmap, 0);
        recognizer.process(image)
            .addOnSuccessListener(text -> {
                JSObject result = new JSObject();
                result.put(
                    "engine",
                    String.format("ML Kit Japanese OCR %.1fx", coordinateScale)
                );
                result.put("regions", buildOcrRegions(text, coordinateScale));
                call.resolve(result);
            })
            .addOnFailureListener(error -> call.reject("本地 OCR 失败", error));
    }

    private Bitmap decodeBitmap(PluginCall call) {
        String base64 = call.getString("base64");
        if (base64 == null) {
            call.reject("缺少图片数据");
            return null;
        }
        try {
            byte[] bytes = Base64.decode(base64, Base64.DEFAULT);
            Bitmap bitmap = BitmapFactory.decodeByteArray(bytes, 0, bytes.length);
            if (bitmap == null) {
                call.reject("无法解码图片");
            }
            return bitmap;
        } catch (Exception error) {
            call.reject("本地图像读取失败", error);
            return null;
        }
    }

    private void analyzeBitmap(
        PluginCall call,
        Bitmap bitmap,
        boolean includeOcr,
        boolean preprocessingApplied
    ) {
        Bitmap ocrBitmap =
            includeOcr && !preprocessingApplied
                ? prepareOcrBitmap(bitmap)
                : bitmap;
        float coordinateScale = includeOcr
            ? (float) ocrBitmap.getWidth() / Math.max(1, bitmap.getWidth())
            : 1f;
        InputImage ocrImage = InputImage.fromBitmap(ocrBitmap, 0);
        InputImage visualImage = InputImage.fromBitmap(bitmap, 0);
        List<Task<?>> tasks = new ArrayList<>();
        Task<Text> ocrTask = includeOcr ? recognizer.process(ocrImage) : null;
        if (ocrTask != null) tasks.add(ocrTask);
        Task<List<ImageLabel>> labelTask = imageLabeler.process(visualImage);
        Task<List<Face>> faceTask = faceDetector.process(visualImage);
        tasks.add(labelTask);
        tasks.add(faceTask);
        final Task<List<BubbleDetector.BubbleBox>> bubbleTask = includeOcr
            ? Tasks.call(
                bubbleExecutor,
                () -> getBubbleDetector().detect(bitmap)
            )
            : null;
        if (includeOcr) {
            tasks.add(bubbleTask);
        }

        Tasks.whenAllComplete(tasks)
            .addOnSuccessListener(completed -> {
                int offset = 0;
                Text text = null;
                if (includeOcr) {
                    Task<?> completedOcr = completed.get(offset++);
                    if (!completedOcr.isSuccessful()) {
                        Exception error = completedOcr.getException();
                        call.reject("本地 OCR 失败", error);
                        return;
                    }
                    text = (Text) completedOcr.getResult();
                }
                JSObject result = new JSObject();
                result.put(
                    "engine",
                    includeOcr
                        ? String.format(
                            "ML Kit Japanese OCR %.1fx + Visual Context",
                            coordinateScale
                        )
                        : "ML Kit Visual Context"
                );
                if (includeOcr) {
                    result.put("regions", buildOcrRegions(text, coordinateScale));
                    result.put("ocrScale", coordinateScale);
                }
                result.put(
                    "visualContext",
                    buildVisualContext(
                        completed.get(offset),
                        completed.get(offset + 1),
                        bitmap.getWidth(),
                        bitmap.getHeight()
                    )
                );
                if (bubbleTask != null) {
                    if (bubbleTask.isSuccessful()) {
                        JSArray bubbles = new JSArray();
                        for (BubbleDetector.BubbleBox bubble : bubbleTask.getResult()) {
                            JSObject item = new JSObject();
                            item.put("x", bubble.x);
                            item.put("y", bubble.y);
                            item.put("width", bubble.width);
                            item.put("height", bubble.height);
                            item.put("score", bubble.score);
                            bubbles.put(item);
                        }
                        result.put("bubbles", bubbles);
                    } else {
                        Exception error = bubbleTask.getException();
                        result.put(
                            "bubbleError",
                            error == null ? "气泡检测失败" : error.getMessage()
                        );
                    }
                }
                call.resolve(result);
            })
            .addOnFailureListener(error ->
                call.reject("本地视觉语境分析失败", error)
            );
    }

    private Bitmap prepareOcrBitmap(Bitmap source) {
        int longestEdge = Math.max(source.getWidth(), source.getHeight());
        float scale = 1f;
        if (longestEdge <= OCR_UPSCALE_MAX_EDGE) {
            scale = 2f;
        } else if (longestEdge <= OCR_MEDIUM_MAX_EDGE) {
            scale = 1.5f;
        }
        if (scale <= 1f) return source;
        int targetWidth = Math.round(source.getWidth() * scale);
        int targetHeight = Math.round(source.getHeight() * scale);
        return Bitmap.createScaledBitmap(
            source,
            targetWidth,
            targetHeight,
            true
        );
    }

    private Bitmap enhanceBubbleBitmap(Bitmap source) {
        int width = source.getWidth();
        int height = source.getHeight();
        if (width < 2 || height < 2) return source;
        int[] pixels = new int[width * height];
        source.getPixels(pixels, 0, width, 0, 0, width, height);
        long[] integral = new long[(width + 1) * (height + 1)];
        int stride = width + 1;
        for (int y = 1; y <= height; y += 1) {
            long row = 0;
            for (int x = 1; x <= width; x += 1) {
                int pixel = pixels[(y - 1) * width + x - 1];
                int luminance = (
                    Color.red(pixel) * 299 +
                    Color.green(pixel) * 587 +
                    Color.blue(pixel) * 114
                ) / 1000;
                row += luminance;
                integral[y * stride + x] =
                    integral[(y - 1) * stride + x] + row;
            }
        }

        int radius = Math.max(4, Math.min(12, Math.min(width, height) / 14));
        int[] output = new int[pixels.length];
        for (int y = 0; y < height; y += 1) {
            int top = Math.max(0, y - radius);
            int bottom = Math.min(height, y + radius + 1);
            for (int x = 0; x < width; x += 1) {
                int left = Math.max(0, x - radius);
                int right = Math.min(width, x + radius + 1);
                long sum =
                    integral[bottom * stride + right] -
                    integral[top * stride + right] -
                    integral[bottom * stride + left] +
                    integral[top * stride + left];
                int localMean = (int) (
                    sum / Math.max(1, (right - left) * (bottom - top))
                );
                int pixel = pixels[y * width + x];
                int luminance = (
                    Color.red(pixel) * 299 +
                    Color.green(pixel) * 587 +
                    Color.blue(pixel) * 114
                ) / 1000;
                output[y * width + x] =
                    luminance < localMean - 12
                        ? Color.BLACK
                        : Color.WHITE;
            }
        }
        Bitmap enhanced = Bitmap.createBitmap(
            width,
            height,
            Bitmap.Config.ARGB_8888
        );
        enhanced.setPixels(output, 0, width, 0, 0, width, height);
        return enhanced;
    }

    private synchronized BubbleDetector getBubbleDetector() {
        if (bubbleDetector == null) {
            bubbleDetector = new BubbleDetector(getContext());
        }
        return bubbleDetector;
    }

    private JSArray buildOcrRegions(Text text, float coordinateScale) {
        JSArray regions = new JSArray();
        int blockId = 0;
        for (Text.TextBlock block : text.getTextBlocks()) {
            String currentBlockId = String.valueOf(blockId++);
            for (Text.Line line : block.getLines()) {
                Rect box = line.getBoundingBox();
                if (box == null || line.getText().trim().isEmpty()) continue;
                JSObject region = new JSObject();
                region.put("sourceText", line.getText());
                region.put("blockId", currentBlockId);
                region.put("x", Math.round(box.left / coordinateScale));
                region.put("y", Math.round(box.top / coordinateScale));
                region.put("width", Math.round(box.width() / coordinateScale));
                region.put("height", Math.round(box.height() / coordinateScale));
                region.put(
                    "orientation",
                    box.height() > box.width() * 1.35
                        ? "vertical"
                        : "horizontal"
                );
                regions.put(region);
            }
        }
        return regions;
    }

    private JSObject buildVisualContext(
        Task<?> labelTask,
        Task<?> faceTask,
        int width,
        int height
    ) {
        JSArray labels = new JSArray();
        JSArray faces = new JSArray();
        if (labelTask.isSuccessful() && labelTask.getResult() != null) {
            @SuppressWarnings("unchecked")
            List<ImageLabel> detectedLabels =
                (List<ImageLabel>) labelTask.getResult();
            for (int index = 0; index < Math.min(12, detectedLabels.size()); index++) {
                ImageLabel label = detectedLabels.get(index);
                JSObject item = new JSObject();
                item.put("text", label.getText());
                item.put("confidence", label.getConfidence());
                labels.put(item);
            }
        }
        if (faceTask.isSuccessful() && faceTask.getResult() != null) {
            @SuppressWarnings("unchecked")
            List<Face> detectedFaces = (List<Face>) faceTask.getResult();
            for (Face face : detectedFaces) {
                Rect box = face.getBoundingBox();
                if (box == null) continue;
                JSObject item = new JSObject();
                item.put("x", box.left / (double) Math.max(1, width));
                item.put("y", box.top / (double) Math.max(1, height));
                item.put("width", box.width() / (double) Math.max(1, width));
                item.put("height", box.height() / (double) Math.max(1, height));
                item.put("smilingProbability", face.getSmilingProbability());
                item.put("leftEyeOpenProbability", face.getLeftEyeOpenProbability());
                item.put("rightEyeOpenProbability", face.getRightEyeOpenProbability());
                faces.put(item);
            }
        }
        JSObject context = new JSObject();
        context.put("labels", labels);
        context.put("faces", faces);
        context.put("analyzedAt", String.valueOf(System.currentTimeMillis()));
        return context;
    }
}
