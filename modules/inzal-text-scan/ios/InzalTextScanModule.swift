import ExpoModulesCore
import UIKit
import Vision

/// Reads the text in one photo with Apple Vision, entirely on the device. The app uses it to refuse
/// listing photos that show a game ID. Nothing is sent anywhere.
public class InzalTextScanModule: Module {
  public func definition() -> ModuleDefinition {
    Name("InzalTextScan")

    // `uri` is a local file URL or an https URL of a photo. Resolves with the lines of text found
    // (empty when the photo cannot be read).
    AsyncFunction("recognizeTextAsync") { (uri: String, promise: Promise) in
      DispatchQueue.global(qos: .userInitiated).async {
        var lines: [String] = []
        if let url = URL(string: uri), let data = try? Data(contentsOf: url), let image = UIImage(data: data)?.cgImage {
          let request = VNRecognizeTextRequest()
          request.recognitionLevel = .accurate
          request.usesLanguageCorrection = false
          do {
            try VNImageRequestHandler(cgImage: image, options: [:]).perform([request])
            lines = (request.results ?? []).compactMap { $0.topCandidates(1).first?.string }
          } catch {
            lines = []
          }
        }
        promise.resolve(lines)
      }
    }
  }
}
