package hiddenmark

import "math"

// Complex represents a complex number as [real, imaginary].
type Complex [2]float64

func complexMul(a, b Complex) Complex {
	return Complex{a[0]*b[0] - a[1]*b[1], a[0]*b[1] + a[1]*b[0]}
}

func complexAdd(a, b Complex) Complex {
	return Complex{a[0] + b[0], a[1] + b[1]}
}

func complexSub(a, b Complex) Complex {
	return Complex{a[0] - b[0], a[1] - b[1]}
}

func complexMag(c Complex) float64 {
	return math.Sqrt(c[0]*c[0] + c[1]*c[1])
}
