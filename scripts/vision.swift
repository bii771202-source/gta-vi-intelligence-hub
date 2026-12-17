import Foundation
import Vision
import ImageIO

// Only decode the bytes supplied on stdin. No URLs, network access or model downloads.
let bytes = FileHandle.standardInput.readDataToEndOfFile()
guard let src = CGImageSourceCreateWithData(bytes as CFData, nil),
      let image = CGImageSourceCreateThumbnailAtIndex(src, 0, [
        kCGImageSourceCreateThumbnailFromImageAlways: true,
        kCGImageSourceCreateThumbnailWithTransform: true,
        kCGImageSourceThumbnailMaxPixelSize: 2400
      ] as CFDictionary) else { exit(2) }
let request = VNRecognizeTextRequest()
request.recognitionLevel = .accurate
request.recognitionLanguages = ["en-US", "zh-Hant"]
request.usesLanguageCorrection = false
try VNImageRequestHandler(cgImage: image).perform([request])
let lines = (request.results ?? []).compactMap { observation -> [String: Any]? in
    guard let item = observation.topCandidates(1).first else { return nil }
    return ["text": item.string, "confidence": item.confidence,
            "centerX": observation.boundingBox.midX, "centerY": observation.boundingBox.midY]
}
FileHandle.standardOutput.write(try JSONSerialization.data(withJSONObject: lines))
