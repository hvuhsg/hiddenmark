package hiddenmark;

import java.io.File;

/**
 * CLI helper: detects a watermark in a PNG.
 * Usage: java hiddenmark.DetectCLI <passphrase> <input.png>
 * Outputs JSON: {"correlation":...,"confidence":...,"present":...}
 */
public class DetectCLI {

    public static void main(String[] args) throws Exception {
        if (args.length != 2) {
            System.err.println("Usage: java hiddenmark.DetectCLI <passphrase> <input.png>");
            System.exit(1);
        }
        String passphrase = args[0];
        String inputPath = args[1];

        Watermark.DetectResult result = ImageUtil.detectFromPng(new File(inputPath), passphrase);

        // Output JSON (no external dependency needed for this simple case)
        System.out.println("{\"correlation\":" + result.correlation
            + ",\"confidence\":" + result.confidence
            + ",\"present\":" + result.present + "}");
    }
}
