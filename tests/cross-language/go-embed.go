// CLI helper: generates a test image, embeds a watermark using Go, saves as PNG.
// Usage: go run go-embed.go <passphrase> <output.png>
package main

import (
	"bytes"
	"fmt"
	"image"
	"image/color"
	"image/png"
	"math"
	"os"

	"github.com/hvuhsg/hiddenmark/sdks/go/hiddenmark"
)

const imageSize = 512

func makeTestImage(size int) []byte {
	type scale struct {
		fx, fy, amp float64
	}
	scales := []scale{
		{0.005, 0.003, 80},
		{0.01, 0.015, 50},
		{0.02, 0.025, 30},
		{0.05, 0.04, 15},
		{0.1, 0.08, 8},
		{0.2, 0.15, 4},
	}

	img := image.NewRGBA(image.Rect(0, 0, size, size))
	for y := 0; y < size; y++ {
		for x := 0; x < size; x++ {
			r, g, b := 128.0, 128.0, 128.0
			for _, s := range scales {
				t := 2 * math.Pi
				r += s.amp * math.Sin(t*s.fx*float64(x)+t*s.fy*float64(y)*0.7)
				g += s.amp * math.Cos(t*s.fx*float64(x)*0.8+t*s.fy*float64(y))
				b += s.amp * math.Sin(t*s.fx*float64(x)*1.1+t*s.fy*float64(y)*0.9+1)
			}
			clamp := func(v float64) uint8 {
				if v < 0 {
					return 0
				}
				if v > 255 {
					return 255
				}
				return uint8(v)
			}
			img.SetRGBA(x, y, color.RGBA{
				R: clamp(math.Round(r)),
				G: clamp(math.Round(g)),
				B: clamp(math.Round(b)),
				A: 255,
			})
		}
	}

	var buf bytes.Buffer
	png.Encode(&buf, img)
	return buf.Bytes()
}

func main() {
	if len(os.Args) != 3 {
		fmt.Fprintf(os.Stderr, "Usage: go run go-embed.go <passphrase> <output.png>\n")
		os.Exit(1)
	}
	passphrase := os.Args[1]
	outputPath := os.Args[2]

	original := makeTestImage(imageSize)
	watermarked, err := hiddenmark.EmbedFromPNG(original, passphrase)
	if err != nil {
		fmt.Fprintf(os.Stderr, "embed error: %v\n", err)
		os.Exit(1)
	}

	if err := os.WriteFile(outputPath, watermarked, 0644); err != nil {
		fmt.Fprintf(os.Stderr, "write error: %v\n", err)
		os.Exit(1)
	}

	// Also save original for negative testing
	origPath := outputPath[:len(outputPath)-4] + "-original.png"
	if err := os.WriteFile(origPath, original, 0644); err != nil {
		fmt.Fprintf(os.Stderr, "write error: %v\n", err)
		os.Exit(1)
	}

	fmt.Println("OK")
}
