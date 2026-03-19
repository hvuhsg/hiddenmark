// swift-tools-version:5.9
import PackageDescription

let package = Package(
    name: "Hiddenmark",
    platforms: [.macOS(.v12)],
    products: [
        .library(name: "Hiddenmark", targets: ["Hiddenmark"]),
        .executable(name: "SwiftEmbed", targets: ["SwiftEmbed"]),
        .executable(name: "SwiftDetect", targets: ["SwiftDetect"]),
    ],
    dependencies: [
        .package(url: "https://github.com/apple/swift-crypto.git", from: "3.0.0"),
    ],
    targets: [
        .systemLibrary(
            name: "CZlib",
            pkgConfig: "zlib",
            providers: [.apt(["zlib1g-dev"]), .brew(["zlib"])]
        ),
        .target(
            name: "Hiddenmark",
            dependencies: [
                .product(name: "Crypto", package: "swift-crypto"),
                "CZlib",
            ]
        ),
        .executableTarget(
            name: "SwiftEmbed",
            dependencies: ["Hiddenmark"]
        ),
        .executableTarget(
            name: "SwiftDetect",
            dependencies: ["Hiddenmark"]
        ),
        .testTarget(
            name: "HiddenmarkTests",
            dependencies: ["Hiddenmark"]
        ),
    ]
)
