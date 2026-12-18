# Compilar Control Financiero APK en Termux (Android)

## 1. Instalar herramientas en Termux
```bash
pkg update && pkg upgrade -y
pkg install -y nodejs-lts openjdk-17 ecj aapt dx zipalign apksigner zip
```

> Nota: Si `android.jar` no viene preinstalado en `$PREFIX/share/aapt/android.jar`, descarga `android-34.jar` y define:
> `export ANDROID_JAR=$HOME/android-34.jar`

## 2. Compilar la aplicación web y empaquetar la APK
```bash
npm install --legacy-peer-deps
npm run build
cd android-termux
chmod +x build.sh
./build.sh
```

## 3. Instalar sin perder datos en actualizaciones futuras
- Conserva siempre el archivo `android-termux/controlfinanciero-release.keystore` generado en la primera compilación.
- Antes de actualizar, exporta un respaldo JSON SHA-256 desde la pestaña **Respaldos / Termux**.
- Instala la nueva APK encima sin desinstalar la versión anterior (`termux-open ControlFinanciero.apk`).
