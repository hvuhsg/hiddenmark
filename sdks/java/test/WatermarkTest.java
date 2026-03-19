import hiddenmark.*;

import java.awt.image.BufferedImage;
import java.io.File;
import javax.imageio.ImageIO;

/**
 * Simple test suite with main() method.
 * Run: java -cp build:test WatermarkTest
 */
public class WatermarkTest {

    static int passed = 0;
    static int failed = 0;

    static void assertEquals(Object expected, Object actual, String msg) {
        if (expected.equals(actual)) {
            passed++;
            System.out.println("  PASS: " + msg);
        } else {
            failed++;
            System.out.println("  FAIL: " + msg + " (expected=" + expected + ", actual=" + actual + ")");
        }
    }

    static void assertTrue(boolean condition, String msg) {
        if (condition) {
            passed++;
            System.out.println("  PASS: " + msg);
        } else {
            failed++;
            System.out.println("  FAIL: " + msg);
        }
    }

    static void assertFalse(boolean condition, String msg) {
        assertTrue(!condition, msg);
    }

    public static void main(String[] args) throws Exception {
        System.out.println("=== Watermark Test Suite ===\n");

        testNextPow2();
        testPrngPattern();
        testFFT1DRoundtrip();
        testEmbedDetectRoundtrip();

        System.out.println("\n=== Results: " + passed + " passed, " + failed + " failed ===");
        if (failed > 0) System.exit(1);
    }

    static void testNextPow2() {
        System.out.println("testNextPow2:");
        assertEquals(1, FFT.nextPow2(1), "nextPow2(1) == 1");
        assertEquals(2, FFT.nextPow2(2), "nextPow2(2) == 2");
        assertEquals(4, FFT.nextPow2(3), "nextPow2(3) == 4");
        assertEquals(512, FFT.nextPow2(512), "nextPow2(512) == 512");
        assertEquals(1024, FFT.nextPow2(513), "nextPow2(513) == 1024");
    }

    static void testPrngPattern() {
        System.out.println("testPrngPattern:");
        byte[] seed = Watermark.hashPassphrase("test-secret-key-for-watermark");
        int[] pattern = Watermark.generateRingPattern(seed);

        assertEquals(300, pattern.length, "pattern length == 300");

        // Expected first 10 values
        int[] expected = {-1, -1, 1, 1, -1, 1, 1, -1, -1, -1};
        for (int i = 0; i < expected.length; i++) {
            assertEquals(expected[i], pattern[i], "pattern[" + i + "] == " + expected[i]);
        }
    }

    static void testFFT1DRoundtrip() {
        System.out.println("testFFT1DRoundtrip:");
        int n = 8;
        double[][] data = new double[n][];
        double[] original = new double[n];
        for (int i = 0; i < n; i++) {
            data[i] = new double[]{i * 10.0, 0};
            original[i] = i * 10.0;
        }

        FFT.fft1d(data, false);
        FFT.fft1d(data, true);

        boolean ok = true;
        for (int i = 0; i < n; i++) {
            if (Math.abs(data[i][0] - original[i]) > 1e-6 || Math.abs(data[i][1]) > 1e-6) {
                ok = false;
                break;
            }
        }
        assertTrue(ok, "FFT1D forward+inverse roundtrip preserves values");
    }

    static void testEmbedDetectRoundtrip() throws Exception {
        System.out.println("testEmbedDetectRoundtrip:");

        // 512x512 needed for reliable detection (enough pixels per ring)
        int size = 512;
        BufferedImage img = new BufferedImage(size, size, BufferedImage.TYPE_INT_RGB);
        double[][] scales = {
            {0.005, 0.003, 80},
            {0.01,  0.015, 50},
            {0.02,  0.025, 30},
            {0.05,  0.04,  15},
            {0.1,   0.08,  8},
            {0.2,   0.15,  4}
        };
        for (int y = 0; y < size; y++) {
            for (int x = 0; x < size; x++) {
                double r = 128, g = 128, b = 128;
                for (double[] s : scales) {
                    double fx = s[0], fy = s[1], amp = s[2];
                    double t = 2 * Math.PI;
                    r += amp * Math.sin(t * fx * x + t * fy * y * 0.7);
                    g += amp * Math.cos(t * fx * x * 0.8 + t * fy * y);
                    b += amp * Math.sin(t * fx * x * 1.1 + t * fy * y * 0.9 + 1);
                }
                int ri = Math.max(0, Math.min(255, (int) Math.round(r)));
                int gi = Math.max(0, Math.min(255, (int) Math.round(g)));
                int bi = Math.max(0, Math.min(255, (int) Math.round(b)));
                img.setRGB(x, y, (ri << 16) | (gi << 8) | bi);
            }
        }

        // Save to temp file
        File tmpFile = File.createTempFile("watermark-test-", ".png");
        tmpFile.deleteOnExit();
        ImageIO.write(img, "png", tmpFile);

        // Embed
        String passphrase = "test-secret-key-for-watermark";
        BufferedImage watermarked = ImageUtil.embedFromPng(tmpFile, passphrase);
        File wmFile = File.createTempFile("watermark-test-wm-", ".png");
        wmFile.deleteOnExit();
        ImageIO.write(watermarked, "png", wmFile);

        // Detect with correct key
        Watermark.DetectResult result = ImageUtil.detectFromPng(wmFile, passphrase);
        System.out.println("    correlation=" + result.correlation + " confidence=" + result.confidence);
        assertTrue(result.present, "watermark detected with correct key");
        assertTrue(result.correlation > 0.3, "correlation > 0.3 with correct key");

        // Detect with wrong key
        Watermark.DetectResult wrongResult = ImageUtil.detectFromPng(wmFile, "completely-different-wrong-key");
        System.out.println("    wrong key correlation=" + wrongResult.correlation + " confidence=" + wrongResult.confidence);
        assertFalse(wrongResult.present, "watermark NOT detected with wrong key");

        // Detect on original (unwatermarked) image
        Watermark.DetectResult origResult = ImageUtil.detectFromPng(tmpFile, passphrase);
        System.out.println("    original correlation=" + origResult.correlation + " confidence=" + origResult.confidence);
        assertFalse(origResult.present, "watermark NOT detected on original image");

        tmpFile.delete();
        wmFile.delete();
    }
}
