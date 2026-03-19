import Foundation
import Hiddenmark

func main() throws {
    let args = CommandLine.arguments
    guard args.count == 3 else {
        fputs("Usage: SwiftDetect <passphrase> <input.png>\n", stderr)
        exit(1)
    }
    let passphrase = args[1]
    let inputPath = args[2]

    let data = try Data(contentsOf: URL(fileURLWithPath: inputPath))
    let result = try detectFromPNG(pngData: data, passphrase: passphrase)

    // Output JSON matching the format expected by cross-language tests
    let json = """
    {"correlation":\(result.correlation),"confidence":\(result.confidence),"present":\(result.present)}
    """
    print(json)
}

try main()
