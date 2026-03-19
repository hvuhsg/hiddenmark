.PHONY: build test clean

build:
	mkdir -p build
	javac -d build src/hiddenmark/*.java

test: build
	javac -d build -cp build test/WatermarkTest.java
	java -cp build WatermarkTest

clean:
	rm -rf build
