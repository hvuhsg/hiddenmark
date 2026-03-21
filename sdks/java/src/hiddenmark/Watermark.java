package hiddenmark;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;

/**
 * Watermark embed/detect logic.
 * Port of the TypeScript implementation in src/lib/watermark/watermark.ts.
 */
public class Watermark {

    // ---- PRNG ----

    private static final class Xorshift128 {
        int s0, s1, s2, s3;

        Xorshift128(byte[] seed) {
            s0 = readLittleEndianInt(seed, 0);
            s1 = readLittleEndianInt(seed, 4);
            s2 = readLittleEndianInt(seed, 8);
            s3 = readLittleEndianInt(seed, 12);
        }

        private static int readLittleEndianInt(byte[] b, int off) {
            return (b[off] & 0xFF)
                | ((b[off + 1] & 0xFF) << 8)
                | ((b[off + 2] & 0xFF) << 16)
                | ((b[off + 3] & 0xFF) << 24);
        }

        /** Returns the next pseudo-random value (treated as unsigned 32-bit). */
        int next() {
            int t = s3;
            t ^= t << 11;
            t ^= t >>> 8;
            s3 = s2;
            s2 = s1;
            s1 = s0;
            t ^= s0;
            t ^= s0 >>> 19;
            s0 = t;
            return t;
        }
    }

    // ---- Hash ----

    /** Hash a passphrase to SHA-256 bytes. */
    public static byte[] hashPassphrase(String passphrase) {
        try {
            MessageDigest md = MessageDigest.getInstance("SHA-256");
            return md.digest(passphrase.getBytes(StandardCharsets.UTF_8));
        } catch (NoSuchAlgorithmException e) {
            throw new RuntimeException("SHA-256 not available", e);
        }
    }

    // ---- Ring pattern ----

    /** Generate a ring pattern of -1/+1 values from a SHA-256 seed. */
    public static int[] generateRingPattern(byte[] seed, int numRings) {
        Xorshift128 prng = new Xorshift128(seed);
        int[] pattern = new int[numRings];
        for (int i = 0; i < numRings; i++) {
            int t = prng.next();
            // Use unsigned interpretation for % 2
            if ((Integer.toUnsignedLong(t) % 2) == 0) {
                pattern[i] = -1;
            } else {
                pattern[i] = 1;
            }
        }
        return pattern;
    }

    public static int[] generateRingPattern(byte[] seed) {
        return generateRingPattern(seed, 300);
    }

    // ---- Ring map ----

    /** Build a map from each pixel in the (shifted) FFT grid to its ring index. -1 if beyond numRings. */
    public static short[] buildRingMap(int width, int height, int numRings) {
        short[] map = new short[width * height];
        int cx = width >> 1;
        int cy = height >> 1;
        int maxRadius = Math.min(cx, cy);
        double ringWidth = (double) maxRadius / numRings;

        for (int y = 0; y < height; y++) {
            for (int x = 0; x < width; x++) {
                double dx = x - cx;
                double dy = y - cy;
                double r = Math.sqrt(dx * dx + dy * dy);
                int ring = (int) Math.floor(r / ringWidth);
                map[y * width + x] = (ring < numRings) ? (short) ring : -1;
            }
        }
        return map;
    }

    // ---- Embed ----

    /**
     * Embed watermark by modulating frequency magnitudes per ring (in-place).
     * Only rings in [startRing, endRing) are modified.
     */
    public static void embedWatermark(double[][][] channels, int width, int height,
                                       int[] pattern, double strength, int startRing, int endRing) {
        int numRings = pattern.length;
        int effectiveEnd = Math.min(endRing, numRings);
        short[] ringMap = buildRingMap(width, height, numRings);

        for (int c = 0; c < channels.length; c++) {
            double[][] shifted = FFT.fftShift(channels[c], width, height);

            for (int i = 0; i < width * height; i++) {
                short ring = ringMap[i];
                if (ring < startRing || ring >= effectiveEnd) continue;
                double factor = 1.0 + strength * pattern[ring];
                shifted[i] = new double[]{shifted[i][0] * factor, shifted[i][1] * factor};
            }

            double[][] unshifted = FFT.fftShift(shifted, width, height);
            System.arraycopy(unshifted, 0, channels[c], 0, width * height);
        }
    }

    // ---- Detect ----

    public static class DetectResult {
        public final double correlation;
        public final double confidence;
        public final boolean present;

        public DetectResult(double correlation, double confidence, boolean present) {
            this.correlation = correlation;
            this.confidence = confidence;
            this.present = present;
        }
    }

    /**
     * Detect watermark by correlating ring magnitude deviations with expected pattern.
     * Only examines rings in [startRing, endRing) — must match embed parameters.
     */
    public static DetectResult detectWatermark(double[][][] channels, int width, int height,
                                                int[] pattern, double threshold, int startRing, int endRing) {
        int numRings = pattern.length;
        int effectiveEnd = Math.min(endRing, numRings);
        short[] ringMap = buildRingMap(width, height, numRings);

        double[] ringSum = new double[numRings];
        double[] ringCount = new double[numRings];

        for (int c = 0; c < channels.length; c++) {
            double[][] shifted = FFT.fftShift(channels[c], width, height);
            for (int i = 0; i < width * height; i++) {
                short ring = ringMap[i];
                if (ring < startRing || ring >= effectiveEnd) continue;
                double mag = Math.sqrt(shifted[i][0] * shifted[i][0] + shifted[i][1] * shifted[i][1]);
                ringSum[ring] += mag;
                ringCount[ring] += 1;
            }
        }

        double[] avgMag = new double[numRings];
        for (int i = startRing; i < effectiveEnd; i++) {
            if (ringCount[i] > 0) {
                avgMag[i] = ringSum[i] / ringCount[i];
            }
        }

        // Deviation from local mean (window of +/-5 rings)
        int windowSize = 5;
        double[] deviation = new double[numRings];
        for (int i = startRing; i < effectiveEnd; i++) {
            double localSum = 0;
            int localCount = 0;
            int jMin = Math.max(startRing, i - windowSize);
            int jMax = Math.min(effectiveEnd - 1, i + windowSize);
            for (int j = jMin; j <= jMax; j++) {
                localSum += avgMag[j];
                localCount++;
            }
            double localMean = localSum / localCount;
            if (localMean > 0) {
                deviation[i] = (avgMag[i] - localMean) / localMean;
            }
        }

        int len = effectiveEnd - startRing;
        double[] observed = new double[len];
        double[] expected = new double[len];
        for (int i = startRing; i < effectiveEnd; i++) {
            observed[i - startRing] = deviation[i];
            expected[i - startRing] = pattern[i];
        }

        double correlation = pearsonCorrelation(observed, expected);
        return new DetectResult(correlation, Math.abs(correlation), Math.abs(correlation) >= threshold);
    }

    // ---- Pearson correlation ----

    public static double pearsonCorrelation(double[] a, double[] b) {
        int n = a.length;
        if (n == 0) return 0;
        double sumA = 0, sumB = 0;
        for (int i = 0; i < n; i++) {
            sumA += a[i];
            sumB += b[i];
        }
        double meanA = sumA / n;
        double meanB = sumB / n;
        double num = 0, denA = 0, denB = 0;
        for (int i = 0; i < n; i++) {
            double da = a[i] - meanA;
            double db = b[i] - meanB;
            num += da * db;
            denA += da * da;
            denB += db * db;
        }
        double den = Math.sqrt(denA * denB);
        return den == 0 ? 0 : num / den;
    }
}
