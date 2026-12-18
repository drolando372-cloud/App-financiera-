#!/data/data/com.termux/files/usr/bin/bash
set -euo pipefail

# Control Financiero - Script de compilación APK en Termux (sin Android Studio)
# Requisitos en Termux: pkg install nodejs-lts openjdk-17 ecj aapt dx zipalign apksigner

ROOT_DIR="$(cd "$(dirname "$0")" && pwd)"
PROJECT_DIR="$(cd "$ROOT_DIR/.." && pwd)"
BUILD_DIR="$ROOT_DIR/build"
ASSETS_DIR="$ROOT_DIR/assets"
KEYSTORE="$ROOT_DIR/controlfinanciero-release.keystore"

echo "[1/6] Verificando herramientas en Termux..."
for cmd in aapt ecj dx zipalign apksigner keytool; do
  if ! command -v "$cmd" >/dev/null 2>&1; then
    echo "ERROR: Falta '$cmd'. Instala con: pkg install aapt ecj dx zipalign apksigner openjdk-17"
    exit 1
  fi
done

# Buscar android.jar del SDK instalado o paquete de Termux
ANDROID_JAR="${ANDROID_JAR:-}"
if [ -z "$ANDROID_JAR" ]; then
  for candidate in \
    "$PREFIX/share/aapt/android.jar" \
    "$PREFIX/share/android/android.jar" \
    "$HOME/android-sdk/platforms/android-34/android.jar" \
    "$HOME/android-sdk/platforms/android-33/android.jar"; do
    if [ -f "$candidate" ]; then
      ANDROID_JAR="$candidate"
      break
    fi
  done
fi

if [ -z "$ANDROID_JAR" ] || [ ! -f "$ANDROID_JAR" ]; then
  echo "ERROR: No se encontró android.jar. Exporta ANDROID_JAR=/ruta/a/android.jar"
  exit 1
fi

echo "[2/6] Compilando interfaz web (Vite) hacia assets/..."
if [ ! -d "$PROJECT_DIR/dist" ]; then
  (cd "$PROJECT_DIR" && npm run build)
fi
rm -rf "$ASSETS_DIR"
mkdir -p "$ASSETS_DIR"
cp -r "$PROJECT_DIR/dist/." "$ASSETS_DIR/"

echo "[3/6] Limpiando carpeta build/ y generando R.java..."
rm -rf "$BUILD_DIR"
mkdir -p "$BUILD_DIR/gen" "$BUILD_DIR/obj" "$BUILD_DIR/apk"

aapt package -f -m \
  -J "$BUILD_DIR/gen" \
  -S "$ROOT_DIR/res" \
  -M "$ROOT_DIR/AndroidManifest.xml" \
  -I "$ANDROID_JAR"

echo "[4/6] Compilando Java con ecj -1.8 y empaquetando classes.dex..."
ecj -1.8 -d "$BUILD_DIR/obj" \
  -cp "$ANDROID_JAR" \
  -sourcepath "$ROOT_DIR/src:$BUILD_DIR/gen" \
  "$ROOT_DIR/src/com/controlfinanciero/MainActivity.java"

dx --dex --output="$BUILD_DIR/apk/classes.dex" "$BUILD_DIR/obj"

echo "[5/6] Empaquetando APK sin alinear..."
aapt package -f \
  -M "$ROOT_DIR/AndroidManifest.xml" \
  -S "$ROOT_DIR/res" \
  -A "$ASSETS_DIR" \
  -I "$ANDROID_JAR" \
  -F "$BUILD_DIR/unaligned.apk"

(cd "$BUILD_DIR/apk" && zip -r "$BUILD_DIR/unaligned.apk" classes.dex)

zipalign -f 4 "$BUILD_DIR/unaligned.apk" "$BUILD_DIR/aligned.apk"

echo "[6/6] Firmando APK..."
if [ ! -f "$KEYSTORE" ]; then
  echo "Generando keystore persistente (conserva este archivo para futuras actualizaciones sin perder datos)..."
  keytool -genkeypair -v \
    -keystore "$KEYSTORE" \
    -alias controlfinanciero \
    -keyalg RSA -keysize 2048 -validity 10000 \
    -storepass controlfinanciero777 \
    -keypass controlfinanciero777 \
    -dname "CN=ControlFinanciero, OU=Personal, O=Local, L=Colombia, C=CO"
fi

apksigner sign \
  --ks "$KEYSTORE" \
  --ks-key-alias controlfinanciero \
  --ks-pass pass:controlfinanciero777 \
  --key-pass pass:controlfinanciero777 \
  --out "$ROOT_DIR/ControlFinanciero.apk" \
  "$BUILD_DIR/aligned.apk"

apksigner verify "$ROOT_DIR/ControlFinanciero.apk"
echo "LISTO: APK generada y verificada en $ROOT_DIR/ControlFinanciero.apk"
