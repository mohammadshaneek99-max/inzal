import DeviceCheck
import ExpoModulesCore

/// Hands the app a fresh Apple DeviceCheck token. The server sends it to Apple to read or set
/// the two per-device bits Apple keeps for us, which survive reinstalling and erasing the device.
public class InzalDeviceCheckModule: Module {
  public func definition() -> ModuleDefinition {
    Name("InzalDeviceCheck")

    AsyncFunction("generateTokenAsync") { (promise: Promise) in
      guard DCDevice.current.isSupported else {
        promise.resolve(nil)
        return
      }
      DCDevice.current.generateToken { data, _ in
        promise.resolve(data?.base64EncodedString())
      }
    }
  }
}
