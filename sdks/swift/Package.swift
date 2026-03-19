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
    targets: [
        .target(
            name: "Hiddenmark",
            dependencies: []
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
