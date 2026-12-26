$ErrorActionPreference = "Stop"

$SdkRoot = if ($env:ANDROID_HOME) { $env:ANDROID_HOME } else { Join-Path $env:LOCALAPPDATA "Android\Sdk" }
$PlatformJar = Join-Path $SdkRoot "platforms\android-35\android.jar"
$BuildTools = Join-Path $SdkRoot "build-tools\36.1.0"
$Aapt2 = Join-Path $BuildTools "aapt2.exe"
$D8 = Join-Path $BuildTools "d8.bat"
$ZipAlign = Join-Path $BuildTools "zipalign.exe"
$ApkSigner = Join-Path $BuildTools "apksigner.bat"

$ProjectDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$BuildDir = Join-Path $ProjectDir "build"
$CompiledRes = Join-Path $BuildDir "res-compiled"
$GenDir = Join-Path $BuildDir "gen"
$ClassesDir = Join-Path $BuildDir "classes"
$DexDir = Join-Path $BuildDir "dex"
$OutPublicDir = Join-Path (Split-Path -Parent (Split-Path -Parent $ProjectDir)) "public\downloads"

$KeystoreDir = Join-Path $env:USERPROFILE ".singseq-keys"
$KeystorePath = Join-Path $KeystoreDir "zhiji-release.jks"
$KeyAlias = "zhiji-release"
$KeyPass = "SingSeqZhiji2026!"

if (Test-Path $BuildDir) { Remove-Item -Recurse -Force $BuildDir }
New-Item -ItemType Directory -Force -Path $CompiledRes, $GenDir, $ClassesDir, $DexDir, $OutPublicDir, $KeystoreDir | Out-Null

# 1. Generate release keystore once (outside git repository)
if (-not (Test-Path $KeystorePath)) {
    Write-Host "[1/6] Creating release keystore at $KeystorePath ..."
    & keytool -genkeypair -v `
        -keystore $KeystorePath `
        -storepass $KeyPass `
        -keypass $KeyPass `
        -alias $KeyAlias `
        -keyalg RSA `
        -keysize 2048 `
        -validity 10000 `
        -dname "CN=Singularity Sequence, OU=Zhiji Mobile, O=Singularity Sequence, L=Wuhan, ST=Hubei, C=CN"
    if ($LASTEXITCODE -ne 0) { throw "keytool failed" }
} else {
    Write-Host "[1/6] Reusing existing release keystore at $KeystorePath"
}

# 2. Generate brand icons
Write-Host "[2/6] Generating brand launcher icons ..."
python (Join-Path $ProjectDir "generate_icons.py")
if ($LASTEXITCODE -ne 0) { throw "icon generation failed" }

# 3. Compile & link Android resources with aapt2
Write-Host "[3/6] Compiling and linking Android resources ..."
& $Aapt2 compile --dir (Join-Path $ProjectDir "res") -o (Join-Path $CompiledRes "resources.zip")
if ($LASTEXITCODE -ne 0) { throw "aapt2 compile failed" }

$BaseApk = Join-Path $BuildDir "zhiji-base.apk"
& $Aapt2 link `
    -I $PlatformJar `
    --manifest (Join-Path $ProjectDir "AndroidManifest.xml") `
    --java $GenDir `
    --min-sdk-version 24 `
    --target-sdk-version 35 `
    --version-code 10000 `
    --version-name "1.0.0" `
    -o $BaseApk `
    (Join-Path $CompiledRes "resources.zip")
if ($LASTEXITCODE -ne 0) { throw "aapt2 link failed" }

# 4. Compile Java sources targeting Java 17 bytecode and convert to classes.dex via d8
Write-Host "[4/6] Compiling Java & building classes.dex ..."
$JavaFiles = @(Get-ChildItem -Path (Join-Path $ProjectDir "src"), $GenDir -Recurse -Filter *.java | ForEach-Object { $_.FullName })
& javac --release 17 -encoding UTF-8 -classpath $PlatformJar -d $ClassesDir @JavaFiles
if ($LASTEXITCODE -ne 0) { throw "javac failed" }

$ClassFiles = @(Get-ChildItem -Path $ClassesDir -Recurse -Filter *.class | ForEach-Object { $_.FullName })
& $D8 --release --min-api 24 --lib $PlatformJar --output $DexDir @ClassFiles
if ($LASTEXITCODE -ne 0) { throw "d8 failed" }

# 5. Package classes.dex into APK, zipalign, and sign (v2 + v3)
Write-Host "[5/6] Packaging, zipaligning, and signing release APK ..."
$UnalignedApk = Join-Path $BuildDir "zhiji-unaligned.apk"
$AlignedApk = Join-Path $BuildDir "zhiji-aligned.apk"
$SignedApk = Join-Path $OutPublicDir "Zhiji-Android-1.0.0.apk"

Copy-Item $BaseApk $UnalignedApk -Force
$DexPath = Join-Path $DexDir "classes.dex"
python -c "import sys, zipfile; z=zipfile.ZipFile(sys.argv[1],'a',zipfile.ZIP_DEFLATED); z.write(sys.argv[2],'classes.dex'); z.close()" $UnalignedApk $DexPath
if ($LASTEXITCODE -ne 0) { throw "adding classes.dex failed" }

& $ZipAlign -f -p 4 $UnalignedApk $AlignedApk
if ($LASTEXITCODE -ne 0) { throw "zipalign failed" }

& $ApkSigner sign --ks $KeystorePath --ks-key-alias $KeyAlias --ks-pass "pass:$KeyPass" --key-pass "pass:$KeyPass" --v1-signing-enabled true --v2-signing-enabled true --v3-signing-enabled true --out $SignedApk $AlignedApk
if ($LASTEXITCODE -ne 0) { throw "apksigner sign failed" }

# 6. Verify signature, badging & emit SHA256SUMS
Write-Host "[6/6] Verifying APK signature and metadata ..."
& $ApkSigner verify --verbose --print-certs $SignedApk
if ($LASTEXITCODE -ne 0) { throw "apksigner verify failed" }

& $Aapt2 dump badging $SignedApk | Select-Object -First 12

$Hash = (Get-FileHash -Algorithm SHA256 $SignedApk).Hash.ToLower()
$SizeBytes = (Get-Item $SignedApk).Length
$ShaFile = Join-Path $OutPublicDir "SHA256SUMS.txt"
"$Hash  Zhiji-Android-1.0.0.apk" | Set-Content -Encoding UTF8 $ShaFile
Write-Host "SUCCESS: $SignedApk ($SizeBytes bytes, SHA-256: $Hash)"
