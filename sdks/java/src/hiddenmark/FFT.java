package hiddenmark;

/**
 * FFT utilities: 1D/2D FFT, fftShift, nextPow2.
 * Port of the TypeScript implementation in src/lib/watermark/fft.ts.
 */
public class FFT {

    /** Complex number represented as double[2] = {real, imag}. */

    public static double[] complexMul(double[] a, double[] b) {
        return new double[]{
            a[0] * b[0] - a[1] * b[1],
            a[0] * b[1] + a[1] * b[0]
        };
    }

    public static double[] complexAdd(double[] a, double[] b) {
        return new double[]{a[0] + b[0], a[1] + b[1]};
    }

    public static double[] complexSub(double[] a, double[] b) {
        return new double[]{a[0] - b[0], a[1] - b[1]};
    }

    /**
     * Radix-2 Cooley-Tukey FFT (in-place, iterative).
     * Input length must be a power of 2.
     */
    public static void fft1d(double[][] data, boolean inverse) {
        int n = data.length;

        // Bit-reversal permutation
        for (int i = 1, j = 0; i < n; i++) {
            int bit = n >> 1;
            while ((j & bit) != 0) {
                j ^= bit;
                bit >>= 1;
            }
            j ^= bit;
            if (i < j) {
                double[] tmp = data[i];
                data[i] = data[j];
                data[j] = tmp;
            }
        }

        // Butterfly
        for (int len = 2; len <= n; len *= 2) {
            int halfLen = len / 2;
            double angle = (2.0 * Math.PI / len) * (inverse ? -1 : 1);
            double[] wBase = {Math.cos(angle), Math.sin(angle)};
            for (int i = 0; i < n; i += len) {
                double[] w = {1.0, 0.0};
                for (int j = 0; j < halfLen; j++) {
                    double[] u = data[i + j];
                    double[] v = complexMul(w, data[i + j + halfLen]);
                    data[i + j] = complexAdd(u, v);
                    data[i + j + halfLen] = complexSub(u, v);
                    w = complexMul(w, wBase);
                }
            }
        }

        if (inverse) {
            for (int i = 0; i < n; i++) {
                data[i][0] /= n;
                data[i][1] /= n;
            }
        }
    }

    /** 2D FFT: apply 1D FFT to each row, then each column. */
    public static void fft2d(double[][] data, int width, int height, boolean inverse) {
        // Rows
        for (int y = 0; y < height; y++) {
            double[][] row = new double[width][];
            for (int x = 0; x < width; x++) {
                row[x] = data[y * width + x];
            }
            fft1d(row, inverse);
            for (int x = 0; x < width; x++) {
                data[y * width + x] = row[x];
            }
        }
        // Columns
        for (int x = 0; x < width; x++) {
            double[][] col = new double[height][];
            for (int y = 0; y < height; y++) {
                col[y] = data[y * width + x];
            }
            fft1d(col, inverse);
            for (int y = 0; y < height; y++) {
                data[y * width + x] = col[y];
            }
        }
    }

    /** FFT shift: swap quadrants so DC component is at the center. */
    public static double[][] fftShift(double[][] data, int width, int height) {
        double[][] shifted = new double[width * height][];
        int halfW = width >> 1;
        int halfH = height >> 1;
        for (int y = 0; y < height; y++) {
            for (int x = 0; x < width; x++) {
                int newX = (x + halfW) % width;
                int newY = (y + halfH) % height;
                shifted[newY * width + newX] = data[y * width + x];
            }
        }
        return shifted;
    }

    /** Round up to the next power of 2. */
    public static int nextPow2(int n) {
        int p = 1;
        while (p < n) p <<= 1;
        return p;
    }
}
