import UIKit
import Capacitor
import ContactsUI

class SceneDelegate: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options connectionOptions: UIScene.ConnectionOptions) {
        guard let windowScene = scene as? UIWindowScene else { return }

        window = UIWindow(windowScene: windowScene)
        window?.rootViewController = QuedBridgeViewController()
        window?.makeKeyAndVisible()

        SceneDelegateProxy.shared.scene(scene, willConnectTo: session, options: connectionOptions)
    }

    func scene(_ scene: UIScene, openURLContexts URLContexts: Set<UIOpenURLContext>) {
        SceneDelegateProxy.shared.scene(scene, openURLContexts: URLContexts)
    }

    func scene(_ scene: UIScene, continue userActivity: NSUserActivity) {
        SceneDelegateProxy.shared.scene(scene, continue: userActivity)
    }
}

/// Vista principal de Capacitor con los plugins propios de QuedApp.
class QuedBridgeViewController: CAPBridgeViewController {
    override open func capacitorDidLoad() {
        bridge?.registerPluginInstance(ContactPickerPlugin())
    }
}

/// Selector de contactos de iOS. No pide permiso de acceso a la agenda: el sistema muestra la agenda
/// y la app solo recibe el contacto y el número que la persona elige.
@objc(ContactPickerPlugin)
public class ContactPickerPlugin: CAPPlugin, CAPBridgedPlugin, CNContactPickerDelegate {
    public let identifier = "ContactPickerPlugin"
    public let jsName = "ContactPicker"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "pick", returnType: CAPPluginReturnPromise)
    ]
    private var pending: CAPPluginCall?

    @objc func pick(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            guard let presenter = self.bridge?.viewController else {
                call.reject("No se pudo abrir la agenda")
                return
            }
            self.pending?.resolve(["cancelled": true])
            self.pending = call
            let picker = CNContactPickerViewController()
            picker.delegate = self
            picker.displayedPropertyKeys = [CNContactPhoneNumbersKey]
            picker.predicateForEnablingContact = NSPredicate(format: "phoneNumbers.@count > 0")
            // Con un solo número se elige el contacto; con varios, la persona toca el número que quiere
            picker.predicateForSelectionOfContact = NSPredicate(format: "phoneNumbers.@count == 1")
            presenter.present(picker, animated: true)
        }
    }

    private func name(_ c: CNContact) -> String {
        // Solo se leen las claves que el selector ha traído (leer otras lanzaría una excepción)
        var parts: [String] = []
        if c.isKeyAvailable(CNContactGivenNameKey) && !c.givenName.isEmpty { parts.append(c.givenName) }
        if c.isKeyAvailable(CNContactFamilyNameKey) && !c.familyName.isEmpty { parts.append(c.familyName) }
        if parts.isEmpty && c.isKeyAvailable(CNContactOrganizationNameKey) { return c.organizationName }
        return parts.joined(separator: " ")
    }

    private func finish(_ result: [String: Any]) {
        pending?.resolve(result)
        pending = nil
    }

    public func contactPicker(_ picker: CNContactPickerViewController, didSelect contact: CNContact) {
        let phones = contact.phoneNumbers.map { $0.value.stringValue }
        finish(["name": name(contact), "phones": phones])
    }

    public func contactPicker(_ picker: CNContactPickerViewController, didSelect contactProperty: CNContactProperty) {
        if let number = contactProperty.value as? CNPhoneNumber {
            finish(["name": name(contactProperty.contact), "phones": [number.stringValue]])
        } else {
            finish(["cancelled": true])
        }
    }

    public func contactPickerDidCancel(_ picker: CNContactPickerViewController) {
        finish(["cancelled": true])
    }
}
