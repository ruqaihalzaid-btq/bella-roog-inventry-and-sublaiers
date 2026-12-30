import AppKit
import AVFoundation
struct Scene: Decodable { let img, ch, en, ar, ven, `var`: String; let r: [Double]; let ra: [Double] }
let lang = CommandLine.arguments[1], out = CommandLine.arguments[2]
let isAr = lang == "ar" // Arabic video: Arabic pages, and the Arabic caption first
let scenes = try! JSONDecoder().decode([Scene].self, from: Data(contentsOf: URL(fileURLWithPath: "scenes.json")))
let W = 1080, H = 1920, fps = 25
func aud(_ i: Int) -> URL { URL(fileURLWithPath: "aud/\(lang)\(i).aiff") }
let lens = scenes.indices.map { i -> Double in let f = try! AVAudioFile(forReading: aud(i)); return Double(f.length) / f.fileFormat.sampleRate }
let lead = 0.45, tail = 0.75
let ink = NSColor(red: 0.04, green: 0.04, blue: 0.04, alpha: 1), burg = NSColor(red: 0.545, green: 0.102, blue: 0.102, alpha: 1)
let ivory = NSColor(red: 0.957, green: 0.937, blue: 0.902, alpha: 1), taupe = NSColor(red: 0.37, green: 0.35, blue: 0.32, alpha: 1)
func text(_ s: String, _ font: NSFont, _ c: NSColor, _ box: NSRect, rtl: Bool = false) {
  let p = NSMutableParagraphStyle(); p.alignment = .center; p.baseWritingDirection = rtl ? .rightToLeft : .leftToRight
  NSAttributedString(string: s, attributes: [.font: font, .foregroundColor: c, .paragraphStyle: p]).draw(with: box, options: [.usesLineFragmentOrigin])
}
func fitted(_ s: String, _ name: String, _ size: CGFloat, _ width: CGFloat) -> NSFont {
  var z = size
  while z > 20 { let f = NSFont(name: name, size: z) ?? .boldSystemFont(ofSize: z); if (s as NSString).size(withAttributes: [.font: f]).width <= width { return f }; z -= 2 }
  return .boldSystemFont(ofSize: 20)
}
let serif = "NewYork-Semibold", arab = "GeezaPro-Bold"
func bitmap(_ draw: () -> Void) -> CGImage {
  let rep = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: W, pixelsHigh: H, bitsPerSample: 8, samplesPerPixel: 4, hasAlpha: true, isPlanar: false, colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0)!
  rep.size = NSSize(width: W, height: H)
  NSGraphicsContext.saveGraphicsState(); let ctx = NSGraphicsContext(bitmapImageRep: rep)!; ctx.imageInterpolation = .high; NSGraphicsContext.current = ctx
  draw(); NSGraphicsContext.restoreGraphicsState(); return rep.cgImage!
}
// Phone picture area, measured from the bottom of the frame.
let pH = 1500.0, pW = 1500.0 * 751 / 1463, pX = (1080 - 1500.0 * 751 / 1463) / 2, pY = 50.0
var ring: [CGRect?] = []
let stills = scenes.enumerated().map { (i, s) -> CGImage in
  bitmap {
    ivory.setFill(); NSRect(x: 0, y: 0, width: W, height: H).fill()
    if s.img == "" || s.img == "qr" {
      let im = NSImage(contentsOfFile: s.img == "qr" ? "img/qr.png" : "img/logo.png")!
      let z = s.img == "qr" ? 620.0 : 560.0
      let card = NSRect(x: (1080 - z - 80) / 2, y: 800, width: z + 80, height: z + 80)
      NSColor.white.setFill(); NSBezierPath(roundedRect: card, xRadius: 56, yRadius: 56).fill()
      im.draw(in: NSRect(x: (1080 - z) / 2, y: 840, width: z, height: z))
      if isAr {
        text(s.ar, fitted(s.ar, arab, 78, 960), ink, NSRect(x: 40, y: 600, width: 1000, height: 125), rtl: true)
        text(s.en, fitted(s.en, serif, 50, 960), taupe, NSRect(x: 40, y: 505, width: 1000, height: 75))
      } else {
        text(s.en, fitted(s.en, serif, 80, 960), ink, NSRect(x: 40, y: 610, width: 1000, height: 110))
        text(s.ar, fitted(s.ar, arab, 58, 960), taupe, NSRect(x: 40, y: 490, width: 1000, height: 100), rtl: true)
      }
      if s.img == "qr" { text("ruqaihalzaid-btq.github.io/\nbella-roog-inventry-and-sublaiers", .systemFont(ofSize: 36, weight: .medium), taupe, NSRect(x: 40, y: 340, width: 1000, height: 110)) }
      ring.append(nil)
    } else {
      let cf = NSFont.systemFont(ofSize: 30, weight: .semibold); let cw = (s.ch as NSString).size(withAttributes: [.font: cf]).width + 56
      burg.setFill(); NSBezierPath(roundedRect: NSRect(x: (1080 - cw) / 2, y: 1836, width: cw, height: 56), xRadius: 28, yRadius: 28).fill()
      text(s.ch, cf, .white, NSRect(x: (1080 - cw) / 2, y: 1843, width: cw, height: 42))
      if isAr {
        text(s.ar, fitted(s.ar, arab, 58, 1000), ink, NSRect(x: 30, y: 1728, width: 1020, height: 92), rtl: true)
        text(s.en, fitted(s.en, serif, 40, 1000), taupe, NSRect(x: 30, y: 1660, width: 1020, height: 60))
      } else {
        text(s.en, fitted(s.en, serif, 60, 1000), ink, NSRect(x: 30, y: 1738, width: 1020, height: 84))
        text(s.ar, fitted(s.ar, arab, 48, 1000), taupe, NSRect(x: 30, y: 1650, width: 1020, height: 78), rtl: true)
      }
      let box = NSRect(x: pX, y: pY, width: pW, height: pH)
      let frame = NSBezierPath(roundedRect: box.insetBy(dx: -12, dy: -12), xRadius: 58, yRadius: 58); ink.setFill(); frame.fill()
      NSGraphicsContext.saveGraphicsState(); NSBezierPath(roundedRect: box, xRadius: 46, yRadius: 46).addClip()
      NSImage(contentsOfFile: "\(isAr ? "img-ar" : "img")/\(s.img).jpg")!.draw(in: box); NSGraphicsContext.restoreGraphicsState()
      let q = isAr ? s.ra : s.r
      ring.append(q.count == 4 ? CGRect(x: pX + q[0] * pW, y: pY + (1 - q[1] - q[3]) * pH, width: q[2] * pW, height: q[3] * pH) : nil)
    }
  }
}
if CommandLine.arguments.count > 3 { // stills only
  for (i, c) in stills.enumerated() { try! NSBitmapImageRep(cgImage: c).representation(using: .jpeg, properties: [.compressionFactor: 0.8])!.write(to: URL(fileURLWithPath: "still\(i).jpg")) }
}
let silent = URL(fileURLWithPath: "silent-\(lang).mp4"); try? FileManager.default.removeItem(at: silent)
let w = try! AVAssetWriter(outputURL: silent, fileType: .mp4)
let input = AVAssetWriterInput(mediaType: .video, outputSettings: [AVVideoCodecKey: AVVideoCodecType.h264, AVVideoWidthKey: W, AVVideoHeightKey: H, AVVideoCompressionPropertiesKey: [AVVideoAverageBitRateKey: 750_000, AVVideoMaxKeyFrameIntervalKey: 50]])
let ad = AVAssetWriterInputPixelBufferAdaptor(assetWriterInput: input, sourcePixelBufferAttributes: [kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_32BGRA, kCVPixelBufferWidthKey as String: W, kCVPixelBufferHeightKey as String: H])
w.add(input); w.startWriting(); w.startSession(atSourceTime: .zero)
var n = 0; var starts: [Double] = []
let full = CGRect(x: 0, y: 0, width: W, height: H)
for i in scenes.indices {
  starts.append(Double(n) / Double(fps))
  let frames = Int((lead + lens[i] + tail) * Double(fps))
  for k in 0..<frames {
    while !input.isReadyForMoreMediaData { usleep(1000) }
    autoreleasepool {
      var pb: CVPixelBuffer?; CVPixelBufferPoolCreatePixelBuffer(nil, ad.pixelBufferPool!, &pb); let b = pb!; CVPixelBufferLockBaseAddress(b, [])
      let c = CGContext(data: CVPixelBufferGetBaseAddress(b), width: W, height: H, bitsPerComponent: 8, bytesPerRow: CVPixelBufferGetBytesPerRow(b), space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.premultipliedFirst.rawValue | CGBitmapInfo.byteOrder32Little.rawValue)!
      let t = Double(k) / Double(fps), fade = min(1, t / 0.35)
      if fade < 1 && i > 0 { c.draw(stills[i - 1], in: full) }
      c.setAlpha(i == 0 ? 1 : fade); c.draw(stills[i], in: full); c.setAlpha(1)
      if let r = ring[i], t > 0.9 {
        let a = min(1, (t - 0.9) / 0.3), p = 10 + 7 * sin((t - 0.9) * 4.2)
        let q = r.insetBy(dx: -p, dy: -p); c.setStrokeColor(burg.withAlphaComponent(a).cgColor); c.setLineWidth(9)
        c.addPath(CGPath(roundedRect: q, cornerWidth: min(40, q.height / 2), cornerHeight: min(40, q.height / 2), transform: nil)); c.strokePath()
      }
      CVPixelBufferUnlockBaseAddress(b, []); ad.append(b, withPresentationTime: CMTime(value: CMTimeValue(n), timescale: CMTimeScale(fps)))
    }
    n += 1
  }
}
input.markAsFinished(); let g = DispatchGroup(); g.enter(); w.finishWriting { g.leave() }; g.wait()
if w.status != .completed { print("video error", w.error as Any); exit(1) }
let sem = DispatchSemaphore(value: 0)
Task {
  do {
    let comp = AVMutableComposition(); let va = AVURLAsset(url: silent); let vt = try await va.loadTracks(withMediaType: .video)[0]; let dur = try await va.load(.duration)
    try comp.addMutableTrack(withMediaType: .video, preferredTrackID: kCMPersistentTrackID_Invalid)!.insertTimeRange(CMTimeRange(start: .zero, duration: dur), of: vt, at: .zero)
    let at = comp.addMutableTrack(withMediaType: .audio, preferredTrackID: kCMPersistentTrackID_Invalid)!
    for i in scenes.indices { let a = AVURLAsset(url: aud(i)); let d = try await a.load(.duration); try at.insertTimeRange(CMTimeRange(start: .zero, duration: d), of: try await a.loadTracks(withMediaType: .audio)[0], at: CMTime(seconds: starts[i] + lead, preferredTimescale: 44100)) }
    let o = URL(fileURLWithPath: out); try? FileManager.default.removeItem(at: o)
    let e = AVAssetExportSession(asset: comp, presetName: AVAssetExportPresetHighestQuality)!; e.shouldOptimizeForNetworkUse = true
    try await e.export(to: o, as: .mp4); print(out, "seconds:", Int(dur.seconds))
  } catch { print("export error", error) }
  sem.signal()
}
sem.wait()
