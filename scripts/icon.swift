// swift icon.swift exports the same vector paths for the web and Home Screen.
import Foundation
import CoreGraphics
import ImageIO
for size in [180,192,512] {
let ctx=CGContext(data:nil,width:size,height:size,bitsPerComponent:8,bytesPerRow:0,space:CGColorSpace(name:CGColorSpace.sRGB)!,bitmapInfo:CGImageAlphaInfo.noneSkipLast.rawValue)!
ctx.translateBy(x:0,y:CGFloat(size))
ctx.scaleBy(x:CGFloat(size)/64,y:-CGFloat(size)/64)
ctx.setFillColor(red:8/255,green:122/255,blue:1,alpha:1)
ctx.fill(CGRect(x:0,y:0,width:64,height:64))

ctx.setStrokeColor(red:1,green:1,blue:1,alpha:1)
ctx.setLineWidth(5)
ctx.setLineCap(.round)
ctx.setLineJoin(.round)
ctx.addLines(between:[CGPoint(x:9,y:33),CGPoint(x:21,y:33),CGPoint(x:28,y:16),CGPoint(x:36,y:48),CGPoint(x:43,y:33),CGPoint(x:55,y:33)])
ctx.strokePath()
let n=size
let out=ctx
 let file=n==180 ? "apple-touch-icon.png" : "icon-\(n).png"
 let dest=CGImageDestinationCreateWithURL(URL(fileURLWithPath:"public/icons/"+file) as CFURL,"public.png" as CFString,1,nil)!
 CGImageDestinationAddImage(dest,out.makeImage()!,nil)
 precondition(CGImageDestinationFinalize(dest))
}
