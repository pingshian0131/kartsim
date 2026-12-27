// A local AppKit icon so that builds require no extra image tools or downloads.
import AppKit

let folder = URL(fileURLWithPath: CommandLine.arguments[1])
for size in [16, 32, 128, 256, 512] {
    for scale in [1, 2] {
        let pixels = size * scale
        let bitmap = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: pixels, pixelsHigh: pixels,
            bitsPerSample: 8, samplesPerPixel: 4, hasAlpha: true, isPlanar: false,
            colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0)!
        NSGraphicsContext.saveGraphicsState()
        NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep: bitmap)
        let context = NSGraphicsContext.current!.cgContext
        context.scaleBy(x: CGFloat(pixels) / 100, y: CGFloat(pixels) / 100)
        let tile = NSBezierPath(roundedRect: NSRect(x: 8, y: 8, width: 84, height: 84), xRadius: 19, yRadius: 19)
        NSGradient(starting: NSColor(srgbRed: 0.05, green: 0.12, blue: 0.27, alpha: 1),
                   ending: NSColor(srgbRed: 0.08, green: 0.38, blue: 0.74, alpha: 1))!.draw(in: tile, angle: 68)
        func mark(_ points: [CGPoint], _ color: NSColor) {
            context.beginPath()
            context.addLines(between: points)
            context.closePath()
            context.setFillColor(color.cgColor)
            context.fillPath()
        }
        let cyan = NSColor(srgbRed: 0.26, green: 0.96, blue: 0.95, alpha: 1)
        mark([.init(x: 17,y: 25), .init(x: 30,y: 75), .init(x: 45,y: 75), .init(x: 32,y: 25)], cyan)
        mark([.init(x: 37,y: 49), .init(x: 63,y: 75), .init(x: 83,y: 75),
              .init(x: 56,y: 49), .init(x: 72,y: 25), .init(x: 53,y: 25)], .white)
        NSGraphicsContext.restoreGraphicsState()
        let suffix = scale == 1 ? "" : "@2x"
        let file = "icon_\(size)x\(size)\(suffix).png"
        try bitmap.representation(using: .png, properties: [:])!.write(to: folder.appendingPathComponent(file))
    }
}
