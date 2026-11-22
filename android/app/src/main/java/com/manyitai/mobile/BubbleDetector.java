package com.manyitai.mobile;

import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Color;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.ByteOrder;
import java.nio.FloatBuffer;
import java.nio.ShortBuffer;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;

import ai.onnxruntime.OnnxJavaType;
import ai.onnxruntime.OnnxTensor;
import ai.onnxruntime.OrtEnvironment;
import ai.onnxruntime.OrtException;
import ai.onnxruntime.OrtSession;

final class BubbleDetector implements AutoCloseable {
    static final class BubbleBox {
        final float x;
        final float y;
        final float width;
        final float height;
        final float score;

        BubbleBox(float x, float y, float width, float height, float score) {
            this.x = x;
            this.y = y;
            this.width = width;
            this.height = height;
            this.score = score;
        }
    }

    private static final int MODEL_WIDTH = 768;
    private static final int MODEL_HEIGHT = 1024;
    private static final float NORM_MEAN = 0.449f;
    private static final float NORM_STD = 0.226f;
    private static final float MASK_THRESHOLD = 0.5f;
    private static final float MIN_SCORE = 0.6f;
    private static final int MIN_AREA = 60;

    private final Context context;
    private final OrtEnvironment environment = OrtEnvironment.getEnvironment();
    private OrtSession session;

    BubbleDetector(Context context) {
        this.context = context.getApplicationContext();
    }

    synchronized List<BubbleBox> detect(Bitmap source) throws IOException, OrtException {
        ensureSession();
        int sourceWidth = source.getWidth();
        int sourceHeight = source.getHeight();
        float scale = Math.min(
            MODEL_WIDTH / (float) Math.max(1, sourceWidth),
            MODEL_HEIGHT / (float) Math.max(1, sourceHeight)
        );
        int resizedWidth = Math.max(1, Math.round(sourceWidth * scale));
        int resizedHeight = Math.max(1, Math.round(sourceHeight * scale));
        int padX = (MODEL_WIDTH - resizedWidth) / 2;
        int padY = (MODEL_HEIGHT - resizedHeight) / 2;

        Bitmap resized = Bitmap.createScaledBitmap(
            source,
            resizedWidth,
            resizedHeight,
            true
        );
        Bitmap canvasBitmap = Bitmap.createBitmap(
            MODEL_WIDTH,
            MODEL_HEIGHT,
            Bitmap.Config.ARGB_8888
        );
        Canvas canvas = new Canvas(canvasBitmap);
        canvas.drawColor(Color.WHITE);
        canvas.drawBitmap(resized, padX, padY, null);
        if (resized != source) resized.recycle();

        int[] pixels = new int[MODEL_WIDTH * MODEL_HEIGHT];
        canvasBitmap.getPixels(
            pixels,
            0,
            MODEL_WIDTH,
            0,
            0,
            MODEL_WIDTH,
            MODEL_HEIGHT
        );
        canvasBitmap.recycle();

        ShortBuffer inputBuffer = ByteBufferFactory.allocateShortBuffer(
            pixels.length
        );
        for (int pixel : pixels) {
            float gray = (
                Color.red(pixel) * 0.299f +
                Color.green(pixel) * 0.587f +
                Color.blue(pixel) * 0.114f
            ) / 255f;
            inputBuffer.put(floatToHalf((gray - NORM_MEAN) / NORM_STD));
        }
        inputBuffer.rewind();

        long[] shape = {1, MODEL_HEIGHT, MODEL_WIDTH, 1};
        try (
            OnnxTensor input = OnnxTensor.createTensor(
                environment,
                inputBuffer,
                shape,
                OnnxJavaType.FLOAT16
            );
            OrtSession.Result result = session.run(
                Collections.singletonMap("image", input)
            )
        ) {
            OnnxTensor output = (OnnxTensor) result.get(0);
            FloatBuffer logits = output.getFloatBuffer();
            boolean[] foreground = new boolean[resizedWidth * resizedHeight];
            float[] probability = new float[foreground.length];
            float[] confidence = new float[foreground.length];
            for (int y = 0; y < resizedHeight; y += 1) {
                for (int x = 0; x < resizedWidth; x += 1) {
                    int modelIndex = ((y + padY) * MODEL_WIDTH + x + padX) * 3;
                    int localIndex = y * resizedWidth + x;
                    float p = sigmoid(logits.get(modelIndex));
                    probability[localIndex] = p;
                    confidence[localIndex] = sigmoid(logits.get(modelIndex + 2));
                    foreground[localIndex] = p >= MASK_THRESHOLD;
                }
            }
            return extractComponents(
                foreground,
                probability,
                confidence,
                resizedWidth,
                resizedHeight,
                padX,
                padY,
                scale,
                sourceWidth,
                sourceHeight
            );
        }
    }

    private synchronized void ensureSession() throws IOException, OrtException {
        if (session != null) return;
        try (InputStream stream = context.getAssets().open(
            "models/bubble-pop-fp16.onnx"
        )) {
            ByteArrayOutputStream output = new ByteArrayOutputStream();
            byte[] buffer = new byte[16384];
            int read;
            while ((read = stream.read(buffer)) >= 0) {
                output.write(buffer, 0, read);
            }
            try (OrtSession.SessionOptions options =
                new OrtSession.SessionOptions()) {
                options.setIntraOpNumThreads(2);
                session = environment.createSession(
                    output.toByteArray(),
                    options
                );
            }
        }
    }

    private static List<BubbleBox> extractComponents(
        boolean[] foreground,
        float[] probability,
        float[] confidence,
        int width,
        int height,
        int padX,
        int padY,
        float scale,
        int sourceWidth,
        int sourceHeight
    ) {
        boolean[] visited = new boolean[foreground.length];
        int[] queue = new int[foreground.length];
        List<BubbleBox> bubbles = new ArrayList<>();
        int[] offsets = {
            -width - 1, -width, -width + 1,
            -1, 1,
            width - 1, width, width + 1
        };

        for (int start = 0; start < foreground.length; start += 1) {
            if (!foreground[start] || visited[start]) continue;
            int head = 0;
            int tail = 0;
            queue[tail++] = start;
            visited[start] = true;
            int area = 0;
            int minX = width;
            int minY = height;
            int maxX = 0;
            int maxY = 0;
            double probabilitySum = 0;
            double confidenceSum = 0;

            while (head < tail) {
                int index = queue[head++];
                int x = index % width;
                int y = index / width;
                area += 1;
                minX = Math.min(minX, x);
                minY = Math.min(minY, y);
                maxX = Math.max(maxX, x);
                maxY = Math.max(maxY, y);
                probabilitySum += probability[index];
                confidenceSum += confidence[index];

                for (int offset : offsets) {
                    int next = index + offset;
                    if (next < 0 || next >= foreground.length || visited[next]) {
                        continue;
                    }
                    int nextX = next % width;
                    int nextY = next / width;
                    if (Math.abs(nextX - x) > 1 || Math.abs(nextY - y) > 1) {
                        continue;
                    }
                    if (!foreground[next]) continue;
                    visited[next] = true;
                    queue[tail++] = next;
                }
            }

            if (area < MIN_AREA) continue;
            float score = (float) (
                (probabilitySum + confidenceSum) / (2.0 * area)
            );
            if (score < MIN_SCORE) continue;

            float left = clamp((minX - padX) / scale, 0, sourceWidth);
            float top = clamp((minY - padY) / scale, 0, sourceHeight);
            float right = clamp((maxX + 1 - padX) / scale, 0, sourceWidth);
            float bottom = clamp((maxY + 1 - padY) / scale, 0, sourceHeight);
            if (right - left < 8 || bottom - top < 8) continue;
            bubbles.add(
                new BubbleBox(
                    left / sourceWidth,
                    top / sourceHeight,
                    (right - left) / sourceWidth,
                    (bottom - top) / sourceHeight,
                    score
                )
            );
        }
        bubbles.sort((left, right) -> {
            int top = Float.compare(left.y, right.y);
            return top != 0 ? top : Float.compare(right.x, left.x);
        });
        return bubbles;
    }

    private static float clamp(float value, float minimum, float maximum) {
        return Math.max(minimum, Math.min(maximum, value));
    }

    private static float sigmoid(float value) {
        return (float) (1.0 / (1.0 + Math.exp(-value)));
    }

    private static short floatToHalf(float value) {
        int bits = Float.floatToIntBits(value);
        int sign = (bits >>> 16) & 0x8000;
        int exponent = (bits >>> 23) & 0xff;
        int mantissa = bits & 0x7fffff;
        if (exponent == 0xff) {
            return (short) (sign | 0x7c00 | (mantissa == 0 ? 0 : 0x200));
        }
        int halfExponent = exponent - 127 + 15;
        if (halfExponent >= 0x1f) return (short) (sign | 0x7c00);
        if (halfExponent <= 0) {
            if (halfExponent < -10) return (short) sign;
            mantissa |= 0x800000;
            int shift = 14 - halfExponent;
            int halfMantissa = mantissa >>> shift;
            int roundBit = 1 << (shift - 1);
            if ((mantissa & roundBit) != 0) halfMantissa += 1;
            return (short) (sign | halfMantissa);
        }
        int halfMantissa = mantissa >>> 13;
        int roundBit = 1 << 12;
        if ((mantissa & roundBit) != 0) {
            halfMantissa += 1;
            if (halfMantissa == 0x400) {
                halfMantissa = 0;
                halfExponent += 1;
                if (halfExponent >= 0x1f) return (short) (sign | 0x7c00);
            }
        }
        return (short) (
            sign |
            (halfExponent << 10) |
            (halfMantissa & 0x3ff)
        );
    }

    @Override
    public synchronized void close() throws OrtException {
        if (session != null) {
            session.close();
            session = null;
        }
    }

    private static final class ByteBufferFactory {
        static ShortBuffer allocateShortBuffer(int elements) {
            return java.nio.ByteBuffer
                .allocateDirect(elements * Short.BYTES)
                .order(ByteOrder.nativeOrder())
                .asShortBuffer();
        }
    }
}
