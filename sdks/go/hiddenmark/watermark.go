package hiddenmark

import (
	"crypto/sha256"
	"math"
)

// xorshift128 PRNG seeded from first 16 bytes of a hash.
type xorshift128 struct {
	s0, s1, s2, s3 uint32
}

func newXorshift128(seed []byte) *xorshift128 {
	return &xorshift128{
		s0: uint32(seed[0]) | uint32(seed[1])<<8 | uint32(seed[2])<<16 | uint32(seed[3])<<24,
		s1: uint32(seed[4]) | uint32(seed[5])<<8 | uint32(seed[6])<<16 | uint32(seed[7])<<24,
		s2: uint32(seed[8]) | uint32(seed[9])<<8 | uint32(seed[10])<<16 | uint32(seed[11])<<24,
		s3: uint32(seed[12]) | uint32(seed[13])<<8 | uint32(seed[14])<<16 | uint32(seed[15])<<24,
	}
}

func (x *xorshift128) next() uint32 {
	t := x.s3
	t ^= t << 11
	t ^= t >> 8
	x.s3 = x.s2
	x.s2 = x.s1
	x.s1 = x.s0
	t ^= x.s0
	t ^= x.s0 >> 19
	x.s0 = t
	return t
}

// HashPassphrase hashes a passphrase to SHA-256 bytes.
func HashPassphrase(passphrase string) []byte {
	h := sha256.Sum256([]byte(passphrase))
	return h[:]
}

// GenerateRingPattern generates a ring pattern of -1/+1 values from a SHA-256 seed.
func GenerateRingPattern(seed []byte, numRings int) []int8 {
	prng := newXorshift128(seed)
	pattern := make([]int8, numRings)
	for i := 0; i < numRings; i++ {
		if prng.next()%2 == 0 {
			pattern[i] = -1
		} else {
			pattern[i] = 1
		}
	}
	return pattern
}

// BuildRingMap maps each pixel in the (shifted) FFT grid to its ring index.
// Returns -1 for pixels beyond numRings.
func BuildRingMap(width, height, numRings int) []int16 {
	m := make([]int16, width*height)
	cx := width >> 1
	cy := height >> 1
	maxRadius := cx
	if cy < maxRadius {
		maxRadius = cy
	}
	ringWidth := float64(maxRadius) / float64(numRings)

	for y := 0; y < height; y++ {
		for x := 0; x < width; x++ {
			dx := float64(x - cx)
			dy := float64(y - cy)
			r := math.Sqrt(dx*dx + dy*dy)
			ring := int(math.Floor(r / ringWidth))
			if ring < numRings {
				m[y*width+x] = int16(ring)
			} else {
				m[y*width+x] = -1
			}
		}
	}
	return m
}

// EmbedWatermark modulates frequency magnitudes per ring (in-place).
// Only rings in [startRing, endRing) are modified.
func EmbedWatermark(channels [][]Complex, width, height int, pattern []int8, strength float64, startRing int, endRing int) {
	numRings := len(pattern)
	if endRing > numRings {
		endRing = numRings
	}
	ringMap := BuildRingMap(width, height, numRings)

	for c := 0; c < len(channels); c++ {
		shifted := FFTShift(channels[c], width, height)

		for i := 0; i < width*height; i++ {
			ring := ringMap[i]
			if ring < int16(startRing) || ring >= int16(endRing) {
				continue
			}
			factor := 1.0 + strength*float64(pattern[ring])
			shifted[i] = Complex{shifted[i][0] * factor, shifted[i][1] * factor}
		}

		unshifted := FFTShift(shifted, width, height)
		copy(channels[c], unshifted)
	}
}

// DetectResult holds the result of watermark detection.
type DetectResult struct {
	Correlation float64
	Confidence  float64
	Present     bool
}

// DetectWatermark correlates ring magnitude deviations with the expected pattern.
// Only examines rings in [startRing, endRing) — must match embed parameters.
func DetectWatermark(channels [][]Complex, width, height int, pattern []int8, threshold float64, startRing int, endRing int) DetectResult {
	numRings := len(pattern)
	if endRing > numRings {
		endRing = numRings
	}
	ringMap := BuildRingMap(width, height, numRings)

	ringSum := make([]float64, numRings)
	ringCount := make([]float64, numRings)

	for c := 0; c < len(channels); c++ {
		shifted := FFTShift(channels[c], width, height)
		for i := 0; i < width*height; i++ {
			ring := ringMap[i]
			if ring < int16(startRing) || ring >= int16(endRing) {
				continue
			}
			mag := complexMag(shifted[i])
			ringSum[ring] += mag
			ringCount[ring] += 1
		}
	}

	avgMag := make([]float64, numRings)
	for i := startRing; i < endRing; i++ {
		if ringCount[i] > 0 {
			avgMag[i] = ringSum[i] / ringCount[i]
		}
	}

	// Deviation from local mean (window of ±5 rings)
	windowSize := 5
	deviation := make([]float64, numRings)
	for i := startRing; i < endRing; i++ {
		localSum := 0.0
		localCount := 0
		jMin := startRing
		if i-windowSize > jMin {
			jMin = i - windowSize
		}
		jMax := endRing - 1
		if i+windowSize < jMax {
			jMax = i + windowSize
		}
		for j := jMin; j <= jMax; j++ {
			localSum += avgMag[j]
			localCount++
		}
		localMean := localSum / float64(localCount)
		if localMean > 0 {
			deviation[i] = (avgMag[i] - localMean) / localMean
		}
	}

	observed := make([]float64, 0, endRing-startRing)
	expected := make([]float64, 0, endRing-startRing)
	for i := startRing; i < endRing; i++ {
		observed = append(observed, deviation[i])
		expected = append(expected, float64(pattern[i]))
	}

	correlation := PearsonCorrelation(observed, expected)
	return DetectResult{
		Correlation: correlation,
		Confidence:  math.Abs(correlation),
		Present:     math.Abs(correlation) >= threshold,
	}
}

// PearsonCorrelation computes the Pearson correlation coefficient.
func PearsonCorrelation(a, b []float64) float64 {
	n := len(a)
	if n == 0 {
		return 0
	}
	var sumA, sumB float64
	for i := 0; i < n; i++ {
		sumA += a[i]
		sumB += b[i]
	}
	meanA := sumA / float64(n)
	meanB := sumB / float64(n)
	var num, denA, denB float64
	for i := 0; i < n; i++ {
		da := a[i] - meanA
		db := b[i] - meanB
		num += da * db
		denA += da * da
		denB += db * db
	}
	den := math.Sqrt(denA * denB)
	if den == 0 {
		return 0
	}
	return num / den
}
