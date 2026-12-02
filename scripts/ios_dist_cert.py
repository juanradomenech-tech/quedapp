#!/usr/bin/env python3
"""Crea un certificado «Apple Distribution» propio con la API de App Store Connect.

Motivo: la firma "en la nube" de Xcode 26 escribe mal los nombres con tilde
(«Doménech») y Apple rechaza la subida con ITMS-90035. Con un certificado
propio en el llavero, Xcode firma en local y el problema desaparece.

Uso: ios_dist_cert.py <salida.p12> <contraseña>
Variables: ASC_KEY_P8, ASC_KEY_ID, ASC_ISSUER_ID
"""
import base64, json, os, sys, time, urllib.request, urllib.error

import jwt
from cryptography import x509
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import rsa
from cryptography.hazmat.primitives.serialization import pkcs12
from cryptography.x509.oid import NameOID

out_path, password = sys.argv[1], sys.argv[2].encode()

token = jwt.encode(
    {"iss": os.environ["ASC_ISSUER_ID"], "iat": int(time.time()),
     "exp": int(time.time()) + 600, "aud": "appstoreconnect-v1"},
    os.environ["ASC_KEY_P8"], algorithm="ES256",
    headers={"kid": os.environ["ASC_KEY_ID"], "typ": "JWT"})

key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
csr = (x509.CertificateSigningRequestBuilder()
       .subject_name(x509.Name([
           x509.NameAttribute(NameOID.COMMON_NAME, "QuedApp CI"),
           x509.NameAttribute(NameOID.COUNTRY_NAME, "ES")]))
       .sign(key, hashes.SHA256()))
csr_pem = csr.public_bytes(serialization.Encoding.PEM).decode()

body = json.dumps({"data": {"type": "certificates", "attributes": {
    "certificateType": "DISTRIBUTION", "csrContent": csr_pem}}}).encode()
req = urllib.request.Request(
    "https://api.appstoreconnect.apple.com/v1/certificates", data=body, method="POST",
    headers={"Authorization": f"Bearer {token}", "Content-Type": "application/json"})
try:
    with urllib.request.urlopen(req) as r:
        data = json.load(r)["data"]
except urllib.error.HTTPError as e:
    print("Error de Apple al crear el certificado:", e.code, e.read().decode()[:800])
    sys.exit(1)

cert = x509.load_der_x509_certificate(base64.b64decode(data["attributes"]["certificateContent"]))
print("Certificado creado:", data["id"], cert.subject.rfc4514_string(), "caduca", cert.not_valid_after_utc)

# Cifrado clásico (3DES/SHA1) para que «security import» de macOS lo acepte.
enc = (serialization.PrivateFormat.PKCS12.encryption_builder()
       .kdf_rounds(2048)
       .key_cert_algorithm(pkcs12.PBES.PBESv1SHA1And3KeyTripleDESCBC)
       .hmac_hash(hashes.SHA1())
       .build(password))
with open(out_path, "wb") as f:
    f.write(pkcs12.serialize_key_and_certificates(b"QuedApp Distribution", key, cert, None, enc))
