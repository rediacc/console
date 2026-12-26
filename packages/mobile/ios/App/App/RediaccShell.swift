import AuthenticationServices
import Capacitor
import CryptoKit
import UIKit

// The iOS half of the thin shell (PLAN-ai-security-fixes-mobile Design J4, J5); the Android twin is
// android/app/src/main/java/com/rediacc/app. With no server selected the bundled picker loads from the app; with one
// selected, `serverURL` is `<origin>/account/`, so the portal loads first-party and Capacitor's bridge answers only
// that origin and the bundled pages.

/// Origin rules, the same as Origins.kt and src/servers.ts: https only, a host, no credentials.
enum Origins {
    static func normalize(_ input: String?) -> String? {
        guard let raw = input?.trimmingCharacters(in: .whitespacesAndNewlines), !raw.isEmpty,
              let comps = URLComponents(string: raw), comps.scheme?.lowercased() == "https",
              let host = comps.host?.lowercased(), !host.isEmpty, comps.user == nil, comps.password == nil
        else { return nil }
        if let port = comps.port, port != 443 { return "https://\(host):\(port)" }
        return "https://\(host)"
    }

    static func portalURL(_ origin: String) -> String { "\(origin)/account/" }

    /// The portal page of an app link `rediacc://open?url=<https page>`, else nil: an https page under `/account/` with
    /// no dot segment and no credentials, the same as Origins.kt appLink and src/shell.ts linkedPage.
    static func appLink(_ link: String?) -> String? {
        guard let link, let comps = URLComponents(string: link), comps.scheme?.lowercased() == "rediacc",
              comps.host == "open", let page = comps.queryItems?.first(where: { $0.name == "url" })?.value,
              normalize(page) != nil, let target = URLComponents(string: page),
              target.percentEncodedPath.hasPrefix("/account/"), target.path.hasPrefix("/account/"),
              !target.percentEncodedPath.components(separatedBy: "/").contains(".."),
              !target.path.components(separatedBy: "/").contains("..")
        else { return nil }
        return page
    }

    /// The hosts the app's Associated Domains name (App.entitlements): native passkeys work there, and every other
    /// server signs in through the server-page callback.
    static let associatedHosts: Set<String> = ["eu.rediacc.cloud", "us.rediacc.cloud", "asia.rediacc.cloud"]
}

enum ServerStore {
    private static let selectedKey = "rediacc.server.selected"
    private static let savedKey = "rediacc.server.saved"

    static var selected: String? {
        get { Origins.normalize(UserDefaults.standard.string(forKey: selectedKey)) }
        set {
            if let v = Origins.normalize(newValue) { UserDefaults.standard.set(v, forKey: selectedKey) } else { UserDefaults.standard.removeObject(forKey: selectedKey) }
        }
    }

    /// The app link whose page is still to be loaded. While its server is not the selected one the shell shows the
    /// picker with that server filled in; selecting a server settles it. Kept with the process only.
    static var link: String?

    static var savedJson: String? {
        get { UserDefaults.standard.string(forKey: savedKey) }
        set { UserDefaults.standard.set(newValue, forKey: savedKey) }
    }
}

class ShellViewController: CAPBridgeViewController {
    override func instanceDescriptor() -> InstanceDescriptor {
        let descriptor = super.instanceDescriptor()
        descriptor.allowedNavigationHostnames = []
        descriptor.errorPath = "offline.html"
        // A page of another server opens the picker, never that server by itself.
        let linked = Origins.normalize(Origins.appLink(ServerStore.link))
        if let origin = ServerStore.selected, linked == nil || linked == origin {
            descriptor.serverURL = Origins.portalURL(origin)
        }
        return descriptor
    }

    /// Load the page an app link named, once its server is the selected one.
    func openLinkedPage() {
        guard let page = Origins.appLink(ServerStore.link), Origins.normalize(page) == ServerStore.selected,
              let url = URL(string: page)
        else { return }
        ServerStore.link = nil
        bridge?.webView?.load(URLRequest(url: url))
    }

    /// Take an app link in: a page of the selected server loads, any other goes through the picker.
    static func open(link: String, in window: UIWindow?) {
        guard let page = Origins.appLink(link) else { return }
        ServerStore.link = link
        if Origins.normalize(page) == ServerStore.selected, let shell = window?.rootViewController as? ShellViewController {
            shell.openLinkedPage()
        } else {
            window?.rootViewController = ShellViewController()
        }
    }

    override func capacitorDidLoad() {
        bridge?.registerPluginInstance(ServerShellPlugin())
        bridge?.registerPluginInstance(PasskeyPlugin())
        // After the shell's own first load, which would replace the linked page.
        DispatchQueue.main.async { self.openLinkedPage() }
    }

    /// Rebuilds the shell around the current selection (the bridge's origin is fixed at load).
    static func reload(from controller: UIViewController?) {
        DispatchQueue.main.async {
            guard let window = controller?.view.window else { return }
            window.rootViewController = ShellViewController()
        }
    }
}

@objc(ServerShellPlugin)
public class ServerShellPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "ServerShellPlugin"
    public let jsName = "ServerShell"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "getState", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "saveList", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "select", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "openPicker", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "retry", returnType: CAPPluginReturnPromise),
    ]

    @objc func getState(_ call: CAPPluginCall) {
        call.resolve([
            "selected": ServerStore.selected ?? NSNull(), "saved": ServerStore.savedJson ?? NSNull(),
            "link": ServerStore.link ?? NSNull(),
        ])
    }

    @objc func saveList(_ call: CAPPluginCall) {
        ServerStore.savedJson = call.getString("json") ?? "[]"
        call.resolve()
    }

    @objc func select(_ call: CAPPluginCall) {
        guard let origin = Origins.normalize(call.getString("origin")) else {
            call.reject("not an https origin")
            return
        }
        ServerStore.selected = origin
        // A link to a page of another server is dropped with the choice of this one.
        if Origins.normalize(Origins.appLink(ServerStore.link)) != origin { ServerStore.link = nil }
        call.resolve()
        ShellViewController.reload(from: bridge?.viewController)
    }

    @objc func openPicker(_ call: CAPPluginCall) {
        ServerStore.selected = nil
        call.resolve()
        ShellViewController.reload(from: bridge?.viewController)
    }

    @objc func retry(_ call: CAPPluginCall) {
        call.resolve()
        ShellViewController.reload(from: bridge?.viewController)
    }
}

/// Base64url helpers for the WebAuthn JSON the portal's passkey-transport.ts exchanges.
enum B64URL {
    static func encode(_ data: Data) -> String {
        data.base64EncodedString().replacingOccurrences(of: "+", with: "-").replacingOccurrences(of: "/", with: "_").replacingOccurrences(of: "=", with: "")
    }

    static func decode(_ s: String) -> Data? {
        var b64 = s.replacingOccurrences(of: "-", with: "+").replacingOccurrences(of: "_", with: "/")
        while b64.count % 4 != 0 { b64 += "=" }
        return Data(base64Encoded: b64)
    }
}

/// Native passkeys with PRF (Design J5) through ASAuthorization, plus the custom-server callback sign-in through
/// ASWebAuthenticationSession. The RP ID must be the selected server's host or a parent of it.
@objc(PasskeyPlugin)
public class PasskeyPlugin: CAPPlugin, CAPBridgedPlugin, ASAuthorizationControllerDelegate,
    ASAuthorizationControllerPresentationContextProviding, ASWebAuthenticationPresentationContextProviding
{
    public let identifier = "PasskeyPlugin"
    public let jsName = "Passkey"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "isAvailable", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "create", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "get", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "webAuthSession", returnType: CAPPluginReturnPromise),
    ]

    private var pending: CAPPluginCall?
    private var authSession: ASWebAuthenticationSession?

    private var selectedHost: String? {
        ServerStore.selected.flatMap { URLComponents(string: $0)?.host }
    }

    static func rpAllowed(_ rpId: String?, host: String) -> Bool {
        guard let rp = rpId?.lowercased(), rp.contains(".") else { return false }
        let h = host.lowercased()
        return h == rp || h.hasSuffix("." + rp)
    }

    @objc func isAvailable(_ call: CAPPluginCall) {
        let host = selectedHost ?? ""
        let associated = Origins.associatedHosts.contains(host)
        call.resolve(["available": associated, "platform": "ios", "callbackLogin": !associated])
    }

    private func parseRequest(_ call: CAPPluginCall, rpPath: String?) -> [String: Any]? {
        guard let raw = call.getString("requestJson"), let data = raw.data(using: .utf8),
              let obj = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any]
        else {
            call.reject("requestJson is required", "bad-request")
            return nil
        }
        let rpId: String?
        if let rpPath { rpId = (obj[rpPath] as? [String: Any])?["id"] as? String } else { rpId = obj["rpId"] as? String }
        guard let host = selectedHost, PasskeyPlugin.rpAllowed(rpId ?? host, host: host) else {
            call.reject("the passkey's site does not match the selected server", "rp-mismatch")
            return nil
        }
        return obj
    }

    private func prfSalt(_ obj: [String: Any]) -> Data? {
        let ext = obj["extensions"] as? [String: Any]
        let prf = ext?["prf"] as? [String: Any]
        let eval = prf?["eval"] as? [String: Any]
        return (eval?["first"] as? String).flatMap(B64URL.decode)
    }

    @objc func create(_ call: CAPPluginCall) {
        guard let obj = parseRequest(call, rpPath: "rp"), let host = selectedHost else { return }
        let rpId = ((obj["rp"] as? [String: Any])?["id"] as? String) ?? host
        guard let challenge = (obj["challenge"] as? String).flatMap(B64URL.decode),
              let user = obj["user"] as? [String: Any], let userId = (user["id"] as? String).flatMap(B64URL.decode),
              let name = user["name"] as? String
        else {
            call.reject("malformed creation options", "bad-request")
            return
        }
        let provider = ASAuthorizationPlatformPublicKeyCredentialProvider(relyingPartyIdentifier: rpId)
        let request = provider.createCredentialRegistrationRequest(challenge: challenge, name: name, userID: userId)
        if #available(iOS 18.0, *), obj["extensions"].flatMap({ ($0 as? [String: Any])?["prf"] }) != nil {
            request.prf = .checkForSupport
        }
        perform(request, call)
    }

    @objc func get(_ call: CAPPluginCall) {
        guard let obj = parseRequest(call, rpPath: nil), let host = selectedHost else { return }
        let rpId = (obj["rpId"] as? String) ?? host
        guard let challenge = (obj["challenge"] as? String).flatMap(B64URL.decode) else {
            call.reject("malformed request options", "bad-request")
            return
        }
        let provider = ASAuthorizationPlatformPublicKeyCredentialProvider(relyingPartyIdentifier: rpId)
        let request = provider.createCredentialAssertionRequest(challenge: challenge)
        if let allow = obj["allowCredentials"] as? [[String: Any]] {
            request.allowedCredentials = allow.compactMap { ($0["id"] as? String).flatMap(B64URL.decode) }
                .map { ASAuthorizationPlatformPublicKeyCredentialDescriptor(credentialID: $0) }
        }
        if #available(iOS 18.0, *), let salt = prfSalt(obj) {
            request.prf = .inputValues(.init(saltInput1: salt))
        }
        perform(request, call)
    }

    private func perform(_ request: ASAuthorizationRequest, _ call: CAPPluginCall) {
        DispatchQueue.main.async {
            self.pending = call
            let controller = ASAuthorizationController(authorizationRequests: [request])
            controller.delegate = self
            controller.presentationContextProvider = self
            controller.performRequests()
        }
    }

    public func presentationAnchor(for controller: ASAuthorizationController) -> ASPresentationAnchor {
        bridge?.viewController?.view.window ?? ASPresentationAnchor()
    }

    public func presentationAnchor(for session: ASWebAuthenticationSession) -> ASPresentationAnchor {
        bridge?.viewController?.view.window ?? ASPresentationAnchor()
    }

    private func finish(_ json: [String: Any]) {
        guard let call = pending else { return }
        pending = nil
        guard let data = try? JSONSerialization.data(withJSONObject: json), let text = String(data: data, encoding: .utf8) else {
            call.reject("could not encode the response", "unknown")
            return
        }
        call.resolve(["responseJson": text])
    }

    public func authorizationController(controller: ASAuthorizationController, didCompleteWithAuthorization authorization: ASAuthorization) {
        if let reg = authorization.credential as? ASAuthorizationPlatformPublicKeyCredentialRegistration {
            let id = B64URL.encode(reg.credentialID)
            var ext: [String: Any] = [:]
            if #available(iOS 18.0, *), let prf = reg.prf { ext["prf"] = ["enabled": prf.isSupported] }
            finish([
                "id": id, "rawId": id, "type": "public-key", "authenticatorAttachment": "platform",
                "response": [
                    "clientDataJSON": B64URL.encode(reg.rawClientDataJSON),
                    "attestationObject": B64URL.encode(reg.rawAttestationObject ?? Data()),
                    "transports": ["internal", "hybrid"],
                ],
                "clientExtensionResults": ext,
            ])
        } else if let assertion = authorization.credential as? ASAuthorizationPlatformPublicKeyCredentialAssertion {
            let id = B64URL.encode(assertion.credentialID)
            var ext: [String: Any] = [:]
            if #available(iOS 18.0, *), let prf = assertion.prf {
                let first = prf.first.withUnsafeBytes { Data($0) }
                ext["prf"] = ["results": ["first": B64URL.encode(first)]]
            }
            finish([
                "id": id, "rawId": id, "type": "public-key", "authenticatorAttachment": "platform",
                "response": [
                    "clientDataJSON": B64URL.encode(assertion.rawClientDataJSON),
                    "authenticatorData": B64URL.encode(assertion.rawAuthenticatorData),
                    "signature": B64URL.encode(assertion.signature),
                    "userHandle": B64URL.encode(assertion.userID),
                ],
                "clientExtensionResults": ext,
            ])
        } else {
            pending?.reject("unexpected credential type", "unknown")
            pending = nil
        }
    }

    public func authorizationController(controller: ASAuthorizationController, didCompleteWithError error: Error) {
        let code = (error as? ASAuthorizationError)?.code == .canceled ? "cancelled" : "unknown"
        pending?.reject(error.localizedDescription, code)
        pending = nil
    }

    /// The custom-server sign-in: opens the server's start page and returns the `rediacc://auth-callback` URL.
    @objc func webAuthSession(_ call: CAPPluginCall) {
        guard let raw = call.getString("url"), let url = URL(string: raw), let scheme = call.getString("callbackScheme"),
              let host = selectedHost, url.scheme == "https", url.host?.lowercased() == host
        else {
            call.reject("the sign-in page must be on the selected server", "rp-mismatch")
            return
        }
        DispatchQueue.main.async {
            let session = ASWebAuthenticationSession(url: url, callbackURLScheme: scheme) { callback, error in
                self.authSession = nil
                if let callback {
                    call.resolve(["url": callback.absoluteString])
                } else if let err = error as? ASWebAuthenticationSessionError, err.code == .canceledLogin {
                    call.reject("cancelled", "cancelled")
                } else {
                    call.reject(error?.localizedDescription ?? "sign-in failed", "unknown")
                }
            }
            session.presentationContextProvider = self
            session.prefersEphemeralWebBrowserSession = false
            self.authSession = session
            session.start()
        }
    }
}
