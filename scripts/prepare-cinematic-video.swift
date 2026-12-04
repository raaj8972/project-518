// macOS: swift scripts/prepare-cinematic-video.swift INPUT.mp4 OUTPUT.mp4 [LAST_FRAME_SECONDS]
// Re-encodes original frames at 1080p HD using Lanczos scaling, mild luminance sharpening, and 2s GOP for smooth native autoplay.
import Foundation
import AVFoundation
import CoreImage
import CoreVideo

guard (3...4).contains(CommandLine.arguments.count) else {
  fatalError("Usage: prepare-cinematic-video.swift INPUT OUTPUT [LAST_FRAME_SECONDS]")
}
let source = URL(fileURLWithPath: CommandLine.arguments[1]).standardizedFileURL
let destination = URL(fileURLWithPath: CommandLine.arguments[2]).standardizedFileURL
guard source != destination else { fatalError("Input and output must differ") }

let asset = AVURLAsset(url: source)
guard let track = asset.tracks(withMediaType: .video).first else { fatalError("No video track") }
let fps = max(1, Int(track.nominalFrameRate.rounded()))
let sourceDuration = CMTimeGetSeconds(asset.duration)
var duration = sourceDuration
if CommandLine.arguments.count == 4 {
  guard let cutoff = Double(CommandLine.arguments[3]), cutoff.isFinite, cutoff >= 0 else {
    fatalError("Invalid last-frame time")
  }
  duration = min(sourceDuration, cutoff + 1 / Double(fps))
}

let srcWidth = Int(track.naturalSize.width)
let srcHeight = Int(track.naturalSize.height)
let scaleFactor = max(1.0, 1080.0 / Double(min(srcWidth, srcHeight)))
let width = ((Int((Double(srcWidth) * scaleFactor).rounded()) + 1) / 2) * 2
let height = ((Int((Double(srcHeight) * scaleFactor).rounded()) + 1) / 2) * 2
let bitrate = width > height ? 9_500_000 : 5_200_000
let keyframeInterval = fps * 2

let reader = try AVAssetReader(asset: asset)
reader.timeRange = CMTimeRange(start: .zero, duration: CMTime(seconds: duration, preferredTimescale: 600))
let output = AVAssetReaderTrackOutput(
  track: track,
  outputSettings: [kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_32BGRA]
)
output.alwaysCopiesSampleData = false
reader.add(output)

try? FileManager.default.removeItem(at: destination)
let writer = try AVAssetWriter(outputURL: destination, fileType: .mp4)
writer.shouldOptimizeForNetworkUse = true
let input = AVAssetWriterInput(
  mediaType: .video,
  outputSettings: [
    AVVideoCodecKey: AVVideoCodecType.h264,
    AVVideoWidthKey: width,
    AVVideoHeightKey: height,
    AVVideoCompressionPropertiesKey: [
      AVVideoAverageBitRateKey: bitrate,
      AVVideoMaxKeyFrameIntervalKey: keyframeInterval,
      AVVideoExpectedSourceFrameRateKey: fps,
      AVVideoProfileLevelKey: AVVideoProfileLevelH264HighAutoLevel,
      AVVideoAllowFrameReorderingKey: true,
    ],
  ]
)
input.expectsMediaDataInRealTime = false
let adaptor = AVAssetWriterInputPixelBufferAdaptor(
  assetWriterInput: input,
  sourcePixelBufferAttributes: [
    kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_32BGRA,
    kCVPixelBufferWidthKey as String: width,
    kCVPixelBufferHeightKey as String: height,
  ]
)
writer.add(input)
guard writer.startWriting(), reader.startReading() else {
  fatalError("Start failed: \(String(describing: writer.error)) / \(String(describing: reader.error))")
}
writer.startSession(atSourceTime: .zero)

let ciContext = CIContext(options: [.useSoftwareRenderer: false])
let targetRect = CGRect(x: 0, y: 0, width: width, height: height)
let colorSpace = CGColorSpace(name: CGColorSpace.sRGB)!
let actualScale = Double(width) / Double(srcWidth)
let aspectRatio = (Double(height) / Double(srcHeight)) / actualScale

var frames = 0
while let sample = output.copyNextSampleBuffer() {
  while !input.isReadyForMoreMediaData {
    if writer.status == .failed { fatalError("Encoder failed: \(String(describing: writer.error))") }
    Thread.sleep(forTimeInterval: 0.002)
  }
  guard let buffer = CMSampleBufferGetImageBuffer(sample) else { continue }
  let pts = CMSampleBufferGetPresentationTimeStamp(sample)
  if width == srcWidth && height == srcHeight {
    guard adaptor.append(buffer, withPresentationTime: pts) else {
      fatalError("Append failed: \(String(describing: writer.error))")
    }
  } else {
    var poolBuf: CVPixelBuffer?
    guard let pool = adaptor.pixelBufferPool,
          CVPixelBufferPoolCreatePixelBuffer(nil, pool, &poolBuf) == kCVReturnSuccess,
          let dst = poolBuf else {
      fatalError("Pixel buffer allocation failed")
    }
    let clamped = CIImage(cvPixelBuffer: buffer).clampedToExtent()
    let lanczos = CIFilter(
      name: "CILanczosScaleTransform",
      parameters: [
        kCIInputImageKey: clamped,
        kCIInputScaleKey: actualScale,
        kCIInputAspectRatioKey: aspectRatio,
      ]
    )!.outputImage!
    let sharpened = CIFilter(
      name: "CISharpenLuminance",
      parameters: [kCIInputImageKey: lanczos, kCIInputSharpnessKey: 0.26]
    )!.outputImage!.cropped(to: targetRect)
    ciContext.render(sharpened, to: dst, bounds: targetRect, colorSpace: colorSpace)
    guard adaptor.append(dst, withPresentationTime: pts) else {
      fatalError("Append failed: \(String(describing: writer.error))")
    }
  }
  frames += 1
}

guard reader.status == .completed else { fatalError("Read failed: \(String(describing: reader.error))") }
input.markAsFinished()
let done = DispatchSemaphore(value: 0)
writer.finishWriting { done.signal() }
done.wait()
guard writer.status == .completed else { fatalError("Finish failed: \(String(describing: writer.error))") }
print("Encoded \(frames) frames, \(width)x\(height), \(fps)fps, \(bitrate / 1000)kbps, \(keyframeInterval)-frame GOP: \(destination.path)")
