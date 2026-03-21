package hiddenmark;

import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.IOException;
import javax.imageio.ImageIO;

/**
 * Image I/O utilities: PNG read/write, FFT conversion.
 */
public class ImageUtil {

    public static class FFTImage {
        public double[][][] channels; // [3][width*height][2]
        public int origW, origH, fftW, fftH;
    }

    /** Load a PNG file and return per-channel FFT arrays. */
    public static FFTImage imageToFFT(File pngFile) throws IOException {
        BufferedImage img = ImageIO.read(pngFile);
        return imageToFFT(img);
    }

    /** Convert a BufferedImage to per-channel FFT arrays. */
    public static FFTImage imageToFFT(BufferedImage img) {
        int origW = img.getWidth();
        int origH = img.getHeight();
        int fftW = FFT.nextPow2(origW);
        int fftH = FFT.nextPow2(origH);
        int numPixels = fftW * fftH;

        double[][][] channels = new double[3][numPixels][];
        for (int c = 0; c < 3; c++) {
            for (int i = 0; i < numPixels; i++) {
                channels[c][i] = new double[]{0, 0};
            }
        }

        for (int y = 0; y < origH; y++) {
            for (int x = 0; x < origW; x++) {
                int rgb = img.getRGB(x, y);
                int r = (rgb >> 16) & 0xFF;
                int g = (rgb >> 8) & 0xFF;
                int b = rgb & 0xFF;
                channels[0][y * fftW + x] = new double[]{r, 0};
                channels[1][y * fftW + x] = new double[]{g, 0};
                channels[2][y * fftW + x] = new double[]{b, 0};
            }
        }

        for (int c = 0; c < 3; c++) {
            FFT.fft2d(channels[c], fftW, fftH, false);
        }

        FFTImage result = new FFTImage();
        result.channels = channels;
        result.origW = origW;
        result.origH = origH;
        result.fftW = fftW;
        result.fftH = fftH;
        return result;
    }

    /** Convert FFT channels back to a BufferedImage via inverse FFT. */
    public static BufferedImage fftToImage(FFTImage img) {
        // Deep-clone before destructive inverse FFT
        double[][][] ch = new double[img.channels.length][][];
        for (int c = 0; c < ch.length; c++) {
            ch[c] = new double[img.channels[c].length][];
            for (int i = 0; i < ch[c].length; i++) {
                ch[c][i] = new double[]{img.channels[c][i][0], img.channels[c][i][1]};
            }
            FFT.fft2d(ch[c], img.fftW, img.fftH, true);
        }

        BufferedImage out = new BufferedImage(img.origW, img.origH, BufferedImage.TYPE_INT_RGB);
        for (int y = 0; y < img.origH; y++) {
            for (int x = 0; x < img.origW; x++) {
                int r = clamp((int) Math.round(ch[0][y * img.fftW + x][0]));
                int g = clamp((int) Math.round(ch[1][y * img.fftW + x][0]));
                int b = clamp((int) Math.round(ch[2][y * img.fftW + x][0]));
                out.setRGB(x, y, (r << 16) | (g << 8) | b);
            }
        }
        return out;
    }

    private static int clamp(int v) {
        if (v < 0) return 0;
        if (v > 255) return 255;
        return v;
    }

    /** Convenience: embed watermark into a PNG file, return watermarked BufferedImage. */
    public static BufferedImage embedFromPng(File pngFile, String passphrase) throws IOException {
        FFTImage img = imageToFFT(pngFile);
        byte[] seed = Watermark.hashPassphrase(passphrase);
        int[] pattern = Watermark.generateRingPattern(seed);
        Watermark.embedWatermark(img.channels, img.fftW, img.fftH, pattern, Config.DEFAULT_STRENGTH, Config.DEFAULT_START_RING, Config.DEFAULT_END_RING);
        return fftToImage(img);
    }

    /** Convenience: detect watermark in a PNG file. */
    public static Watermark.DetectResult detectFromPng(File pngFile, String passphrase) throws IOException {
        FFTImage img = imageToFFT(pngFile);
        byte[] seed = Watermark.hashPassphrase(passphrase);
        int[] pattern = Watermark.generateRingPattern(seed);
        return Watermark.detectWatermark(img.channels, img.fftW, img.fftH, pattern, Config.DEFAULT_THRESHOLD, Config.DEFAULT_START_RING, Config.DEFAULT_END_RING);
    }

    /** Write a BufferedImage as PNG to a file. */
    public static void writePng(BufferedImage img, File file) throws IOException {
        ImageIO.write(img, "png", file);
    }
}
