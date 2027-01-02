"""Use only native stores. Never select a plugin, file backend or fallback chain."""
import sys
from uuid import uuid4

SERVICE = "Lokalassistent.Mail"


class CredentialError(Exception):
    pass


def native_backend():
    try:
        if sys.platform == "darwin":
            from keyring.backends.macOS import Keyring
        elif sys.platform == "win32":
            from keyring.backends.Windows import WinVaultKeyring as Keyring
        elif sys.platform.startswith("linux"):
            from keyring.backends.SecretService import Keyring
        else:
            return None
        return Keyring() if Keyring.priority > 0 else None
    except Exception:
        return None


class Vault:
    def __init__(self):
        self.backend = native_backend()

    def call(self, operation, reference, *args):
        if self.backend is None:
            raise CredentialError("Kein sicherer Systemschlüsselbund verfügbar.")
        try:
            return getattr(self.backend, operation)(SERVICE, reference, *args)
        except Exception:
            raise CredentialError("Zugriff auf den Systemschlüsselbund fehlgeschlagen.") from None

    def save(self, account, secret):
        reference = account.identity() + "-" + uuid4().hex
        self.call("set_password", reference, secret)
        return reference

    def load(self, account, reference):
        if not reference or not reference.startswith(account.identity() + "-"):
            raise CredentialError("Für dieses Konto neue Zugangsdaten eingeben.")
        value = self.call("get_password", reference)
        if not value:
            raise CredentialError("Keine gespeicherten Zugangsdaten gefunden.")
        return value

    def remove(self, reference):
        self.call("delete_password", reference)
