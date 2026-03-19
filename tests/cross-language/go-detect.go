// CLI helper: detects a watermark in a PNG using Go.
// Usage: go run go-detect.go <passphrase> <input.png>
// Outputs JSON: { "correlation": ..., "confidence": ..., "present": ... }
package main

import (
	"encoding/json"
	"fmt"
	"os"

	"github.com/hvuhsg/hiddenmark/sdks/go/hiddenmark"
)

func main() {
	if len(os.Args) != 3 {
		fmt.Fprintf(os.Stderr, "Usage: go run go-detect.go <passphrase> <input.png>\n")
		os.Exit(1)
	}
	passphrase := os.Args[1]
	inputPath := os.Args[2]

	data, err := os.ReadFile(inputPath)
	if err != nil {
		fmt.Fprintf(os.Stderr, "read error: %v\n", err)
		os.Exit(1)
	}

	result, err := hiddenmark.DetectFromPNG(data, passphrase)
	if err != nil {
		fmt.Fprintf(os.Stderr, "detect error: %v\n", err)
		os.Exit(1)
	}

	out, _ := json.Marshal(map[string]interface{}{
		"correlation": result.Correlation,
		"confidence":  result.Confidence,
		"present":     result.Present,
	})
	fmt.Println(string(out))
}
