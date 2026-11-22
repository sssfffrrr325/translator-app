package com.manyitai.mobile;

import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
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

@CapacitorPlugin(name = "LocalOcr")
public class LocalOcrPlugin extends Plugin {
    private static final int OCR_UPSCALE_MAX_EDGE = 1600;
    private static final int OCR_MEDIUM_MAX_EDGE = 2400;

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
