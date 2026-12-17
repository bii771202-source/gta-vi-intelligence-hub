import Foundation
import AVFoundation
import ImageIO
import UniformTypeIdentifiers

// Read only a local media file. No remote player, streaming manifests or URL fallback.
let args = CommandLine.arguments
let asset = AVURLAsset(url: URL(fileURLWithPath: args[1]))
let duration = try await asset.load(.duration).seconds
guard duration.isFinite, duration > 0, try await !asset.load(.hasProtectedContent),
      try await !asset.loadTracks(withMediaType: .video).isEmpty else { exit(2) }
let generator = AVAssetImageGenerator(asset: asset)
generator.appliesPreferredTrackTransform = true
generator.maximumSize = CGSize(width: 1920, height: 1080)
let output = URL(fileURLWithPath: args[2], isDirectory: true)
let start = Int(args[3])!
var frames = [Int]()
var chapters = [[String:Any]]()
var captions = [[String:Any]]()

// QuickTime tx3g samples start with a two-byte big-endian UTF-8 byte count.
// Ignore unsupported encodings instead of treating arbitrary packets as text.
func timedText(_ track: AVAssetTrack) throws -> [[String:Any]] {
    let reader = try AVAssetReader(asset:asset)
    let output = AVAssetReaderTrackOutput(track: track, outputSettings:nil)
    guard reader.canAdd(output) else { return [] }
    reader.add(output)
    guard reader.startReading() else { return [] }
    defer { reader.cancelReading() }
    var cues = [[String:Any]]()
    var total = 0
    while cues.count < 400, total < 32000, let sample = output.copyNextSampleBuffer() {
        guard let format = CMSampleBufferGetFormatDescription(sample),
              CMFormatDescriptionGetMediaSubType(format) == kCMTextFormatType_3GText,
              let block = CMSampleBufferGetDataBuffer(sample) else { break }
        let size = CMBlockBufferGetDataLength(block)
        guard size > 2, size < 65536 else { continue }
        var bytes = [UInt8](repeating:0, count:size)
        guard CMBlockBufferCopyDataBytes(block, atOffset:0, dataLength:size, destination:&bytes) == noErr else { continue }
        let count = Int(bytes[0])*256 + Int(bytes[1])
        let start = CMSampleBufferGetPresentationTimeStamp(sample).seconds
        guard count > 0, count <= size-2, start.isFinite, start >= 0,
              let text = String(bytes:bytes[2..<(count+2)], encoding:.utf8) else { continue }
        cues.append(["start":start,"text":text])
        total += count
    }
    return cues
}
if start == 0 {
    if let tracks = try? await asset.loadTracks(withMediaType:.subtitle) {
        for track in tracks {
            if let found = try? timedText(track), !found.isEmpty { captions=found; break }
        }
    }
    for group in try await asset.loadChapterMetadataGroups(bestMatchingPreferredLanguages: ["en","zh-Hant"]) {
        if let title = try await group.items.first(where: {$0.commonKey == .commonKeyTitle})?.load(.stringValue) {
            chapters.append(["title":title,"start":group.timeRange.start.seconds])
        }
    }
}
for sec in stride(from:start, to:min(start+30,Int(ceil(duration))), by:10) {
    let (image,time) = try await generator.image(at: CMTime(seconds:Double(sec),preferredTimescale:600))
    guard time.seconds.isFinite, time.seconds >= 0 else {continue}
    let ms = Int((time.seconds*1000).rounded())
    let file = output.appendingPathComponent("\(ms).jpg")
    guard let writer = CGImageDestinationCreateWithURL(file as CFURL,UTType.jpeg.identifier as CFString,1,nil) else {exit(3)}
    CGImageDestinationAddImage(writer,image,nil)
    guard CGImageDestinationFinalize(writer) else {exit(4)}
    frames.append(ms)
}
let result:[String:Any] = ["frames":frames,"captions":captions,"chapters":chapters,"done":Double(start+30) >= duration]
FileHandle.standardOutput.write(try JSONSerialization.data(withJSONObject:result))
