package hiddenmark

import "math"

// NextPow2 rounds up to the next power of 2.
func NextPow2(n int) int {
	p := 1
	for p < n {
		p <<= 1
	}
	return p
}

// FFT1D performs an in-place radix-2 Cooley-Tukey FFT.
// Input length must be a power of 2.
func FFT1D(data []Complex, inverse bool) {
	n := len(data)

	// Bit-reversal permutation
	for i, j := 1, 0; i < n; i++ {
		bit := n >> 1
		for j&bit != 0 {
			j ^= bit
			bit >>= 1
		}
		j ^= bit
		if i < j {
			data[i], data[j] = data[j], data[i]
		}
	}

	for length := 2; length <= n; length *= 2 {
		halfLen := length / 2
		angle := 2 * math.Pi / float64(length)
		if inverse {
			angle = -angle
		}
		wBase := Complex{math.Cos(angle), math.Sin(angle)}
		for i := 0; i < n; i += length {
			w := Complex{1, 0}
			for j := 0; j < halfLen; j++ {
				u := data[i+j]
				v := complexMul(w, data[i+j+halfLen])
				data[i+j] = complexAdd(u, v)
				data[i+j+halfLen] = complexSub(u, v)
				w = complexMul(w, wBase)
			}
		}
	}

	if inverse {
		nf := float64(n)
		for i := range data {
			data[i][0] /= nf
			data[i][1] /= nf
		}
	}
}

// FFT2D performs a 2D FFT by applying 1D FFT to each row, then each column.
func FFT2D(data []Complex, width, height int, inverse bool) {
	// Rows
	for y := 0; y < height; y++ {
		row := make([]Complex, width)
		for x := 0; x < width; x++ {
			row[x] = data[y*width+x]
		}
		FFT1D(row, inverse)
		for x := 0; x < width; x++ {
			data[y*width+x] = row[x]
		}
	}
	// Columns
	for x := 0; x < width; x++ {
		col := make([]Complex, height)
		for y := 0; y < height; y++ {
			col[y] = data[y*width+x]
		}
		FFT1D(col, inverse)
		for y := 0; y < height; y++ {
			data[y*width+x] = col[y]
		}
	}
}

// FFTShift swaps quadrants so the DC component is at the center.
// Applying twice reverses it.
func FFTShift(data []Complex, width, height int) []Complex {
	shifted := make([]Complex, width*height)
	halfW := width >> 1
	halfH := height >> 1
	for y := 0; y < height; y++ {
		for x := 0; x < width; x++ {
			newX := (x + halfW) % width
			newY := (y + halfH) % height
			shifted[newY*width+newX] = data[y*width+x]
		}
	}
	return shifted
}
