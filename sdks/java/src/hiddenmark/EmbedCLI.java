package hiddenmark;

import java.awt.image.BufferedImage;
import java.io.File;
import javax.imageio.ImageIO;

/**
 * CLI helper: generates a test image, embeds a watermark, saves as PNG.
 * Usage: java hiddenmark.EmbedCLI <passphrase> <output.png>
 */
public class EmbedCLI {

    private static final int IMAGE_SIZE = 512;

    private static BufferedImage makeTestImage(int size) {
        double[][] scales = {
            {0.005, 0.003, 80},
            {0.01,  0.015, 50},
            {0.02,  0.025, 30},
            {0.05,  0.04,  15},
            {0.1,   0.08,  8},
            {0.2,   0.15,  4}
        };

        BufferedImage img = new BufferedImage(size, size, BufferedImage.TYPE_INT_RGB);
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
                int ri = clamp((int) Math.round(r));
                int gi = clamp((int) Math.round(g));
                int bi = clamp((int) Math.round(b));
                img.setRGB(x, y, (ri << 16) | (gi << 8) | bi);
            }
        }
        return img;
    }

    private static int clamp(int v) {
        if (v < 0) return 0;
        if (v > 255) return 255;
        return v;
    }

    public static void main(String[] args) throws Exception {
        if (args.length != 2) {
            System.err.println("Usage: java hiddenmark.EmbedCLI <passphrase> <output.png>");
            System.exit(1);
        }
        String passphrase = args[0];
        String outputPath = args[1];

        // Generate test image
        BufferedImage original = makeTestImage(IMAGE_SIZE);

        // Save original for negative testing
        String origPath = outputPath.replaceAll("\\.png$", "-original.png");
        ImageIO.write(original, "png", new File(origPath));

        // Embed watermark
        // We need to go through FFT pipeline
        ImageUtil.FFTImage fftImg = ImageUtil.imageToFFT(original);
        byte[] seed = Watermark.hashPassphrase(passphrase);
        int[] pattern = Watermark.generateRingPattern(seed);
        Watermark.embedWatermark(fftImg.channels, fftImg.fftW, fftImg.fftH, pattern, Config.DEFAULT_STRENGTH, Config.DEFAULT_START_RING, Config.DEFAULT_END_RING);
        BufferedImage watermarked = ImageUtil.fftToImage(fftImg);

        ImageIO.write(watermarked, "png", new File(outputPath));
        System.out.println("OK");
    }
}
