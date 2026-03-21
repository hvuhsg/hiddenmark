package hiddenmark

import (
	"bytes"
	"image"
	"image/color"
	"image/png"
	"math"
)

// ImageToFFT loads a PNG image and returns per-channel FFT arrays.
func ImageToFFT(pngData []byte) (channels [][]Complex, origW, origH, fftW, fftH int, err error) {
	img, err := png.Decode(bytes.NewReader(pngData))
	if err != nil {
		return nil, 0, 0, 0, 0, err
	}

	bounds := img.Bounds()
	origW = bounds.Dx()
	origH = bounds.Dy()
	fftW = NextPow2(origW)
	fftH = NextPow2(origH)
	numPixels := fftW * fftH

	channels = make([][]Complex, 3)
	for c := 0; c < 3; c++ {
		data := make([]Complex, numPixels)
		channels[c] = data
	}

	for y := 0; y < origH; y++ {
		for x := 0; x < origW; x++ {
			r, g, b, _ := img.At(bounds.Min.X+x, bounds.Min.Y+y).RGBA()
			// RGBA() returns 16-bit; scale to 8-bit
			channels[0][y*fftW+x] = Complex{float64(r >> 8), 0}
			channels[1][y*fftW+x] = Complex{float64(g >> 8), 0}
			channels[2][y*fftW+x] = Complex{float64(b >> 8), 0}
		}
	}

	for c := 0; c < 3; c++ {
		FFT2D(channels[c], fftW, fftH, false)
	}

	return channels, origW, origH, fftW, fftH, nil
}

// FFTToImage converts FFT channels back to a PNG image via inverse FFT.
func FFTToImage(channels [][]Complex, origW, origH, fftW, fftH int) ([]byte, error) {
	// Deep-clone before destructive inverse FFT
	ch := make([][]Complex, len(channels))
	for c := 0; c < len(channels); c++ {
		ch[c] = make([]Complex, len(channels[c]))
		copy(ch[c], channels[c])
		FFT2D(ch[c], fftW, fftH, true)
	}

	img := image.NewRGBA(image.Rect(0, 0, origW, origH))
	for y := 0; y < origH; y++ {
		for x := 0; x < origW; x++ {
			r := clamp(math.Round(ch[0][y*fftW+x][0]))
			g := clamp(math.Round(ch[1][y*fftW+x][0]))
			b := clamp(math.Round(ch[2][y*fftW+x][0]))
			img.SetRGBA(x, y, color.RGBA{R: uint8(r), G: uint8(g), B: uint8(b), A: 255})
		}
	}

	var buf bytes.Buffer
	if err := png.Encode(&buf, img); err != nil {
		return nil, err
	}
	return buf.Bytes(), nil
}

func clamp(v float64) float64 {
	if v < 0 {
		return 0
	}
	if v > 255 {
		return 255
	}
	return v
}

// EmbedFromPNG is a convenience function: takes a PNG, embeds watermark, returns PNG.
func EmbedFromPNG(pngData []byte, passphrase string) ([]byte, error) {
	channels, origW, origH, fftW, fftH, err := ImageToFFT(pngData)
	if err != nil {
		return nil, err
	}

	seed := HashPassphrase(passphrase)
	pattern := GenerateRingPattern(seed, DefaultNumRings)
	EmbedWatermark(channels, fftW, fftH, pattern, DefaultStrength, DefaultStartRing, DefaultEndRing)
	return FFTToImage(channels, origW, origH, fftW, fftH)
}

// DetectFromPNG is a convenience function: takes a PNG, detects watermark.
func DetectFromPNG(pngData []byte, passphrase string) (DetectResult, error) {
	channels, _, _, fftW, fftH, err := ImageToFFT(pngData)
	if err != nil {
		return DetectResult{}, err
	}

	seed := HashPassphrase(passphrase)
	pattern := GenerateRingPattern(seed, DefaultNumRings)

	return DetectWatermark(channels, fftW, fftH, pattern, DefaultThreshold, DefaultStartRing, DefaultEndRing), nil
}
