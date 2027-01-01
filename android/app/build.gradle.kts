import java.util.Properties

plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
    id("com.chaquo.python")
}

// release 签名配置：读取 android/key.properties（由 make apk-release 首次运行时自动生成，也可自行填写）
val keystorePropertiesFile = rootProject.file("key.properties")
val keystoreProperties = Properties().apply {
    if (keystorePropertiesFile.exists()) {
        keystorePropertiesFile.inputStream().use { load(it) }
    }
}

android {
    namespace = "com.wen.douyin.downloader"
    compileSdk = 35

    defaultConfig {
        applicationId = "com.wen.douyin.downloader"
        minSdk = 24
        targetSdk = 35
        versionCode = 2
        versionName = "1.0.1"

        ndk {
            // arm64-v8a 供真机；x86_64 供电脑上的 Android 模拟器（体积会增大）
            abiFilters += listOf("arm64-v8a", "x86_64")
        }
    }

    signingConfigs {
        if (keystorePropertiesFile.exists()) {
            create("release") {
                storeFile = rootProject.file(keystoreProperties.getProperty("storeFile"))
                storePassword = keystoreProperties.getProperty("storePassword")
                keyAlias = keystoreProperties.getProperty("keyAlias")
                keyPassword = keystoreProperties.getProperty("keyPassword")
            }
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            signingConfig = signingConfigs.findByName("release")
        }
    }

    packaging {
        jniLibs {
            // 保留传统解包方式：把 ffmpeg 可执行文件（libffmpeg_exec.so）解到 nativeLibraryDir，
            // Android 10+ 不允许执行应用可写目录里的文件，但允许执行安装包解出的原生库
            useLegacyPackaging = true
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    kotlinOptions {
        jvmTarget = "17"
    }

    // 前端构建产物（frontend/dist）同步为 Android assets，运行时由原生层解到应用私有目录
    val syncFrontendAssets = tasks.register<Sync>("syncFrontendAssets") {
        from(rootProject.file("../frontend/dist"))
        into(layout.buildDirectory.dir("generated/androidAssets/frontend/dist"))
    }

    // 只同步后端 src/ 下的 .py 源码，避免 __pycache__ 等缓存文件进入 APK
    val syncPythonSources = tasks.register<Sync>("syncPythonSources") {
        from(rootProject.file("../src")) {
            include("**/*.py")
            exclude("**/__pycache__/**")
        }
        into(layout.buildDirectory.dir("generated/python/src"))
    }

    sourceSets {
        getByName("main") {
            assets.srcDir(layout.buildDirectory.dir("generated/androidAssets"))
        }
    }

    tasks.named("preBuild") {
        dependsOn(syncFrontendAssets, syncPythonSources)
    }
    // 显式声明生成目录作为合并任务的输入，避免 Gradle 报隐式依赖错误
    tasks.matching { it.name.startsWith("merge") && it.name.endsWith("Assets") }.configureEach {
        dependsOn(syncFrontendAssets)
    }
    tasks.matching { it.name.startsWith("merge") && it.name.endsWith("PythonSources") }.configureEach {
        dependsOn(syncPythonSources)
    }
}

// 供 make apk 调用：构建完成后把 APK 复制到仓库根目录 release/（跨 cmd / sh 通用）
tasks.register<Copy>("releaseDebugApk") {
    dependsOn("assembleDebug")
    from(layout.buildDirectory.file("outputs/apk/debug/app-debug.apk"))
    into(rootProject.projectDir.parentFile.resolve("release"))
    rename { "DouyinDownloader-Android-debug.apk" }
}

// 供 make apk-release 调用：构建已签名的 release APK 并复制到仓库根目录 release/
tasks.register<Copy>("releaseApk") {
    dependsOn("assembleRelease")
    val signedApk = layout.buildDirectory.file("outputs/apk/release/app-release.apk")
    from(signedApk)
    into(rootProject.projectDir.parentFile.resolve("release"))
    rename { "DouyinDownloader-Android-release.apk" }
    doFirst {
        if (!signedApk.get().asFile.exists()) {
            throw GradleException(
                "未找到已签名的 release APK（${signedApk.get().asFile}），请检查 android/key.properties 签名配置"
            )
        }
    }
}

chaquopy {
    defaultConfig {
        version = "3.13"
        // Chaquopy 构建期需要 Python 3.13，默认从系统 PATH 查找；
        // 直接指定项目 .venv 里的解释器，避免 PowerShell / Android Studio 下找不到 python3.13 而报错
        val venvPython = listOf(
            rootProject.file("../.venv/Scripts/python.exe"),
            rootProject.file("../.venv/bin/python"),
        ).firstOrNull { it.exists() }
        if (venvPython != null) {
            buildPython(venvPython.absolutePath)
        }
        pip {
            // 只安装 Android 上可用的纯 Python 依赖：
            // - 不装 selenium（WebView 登录替代）、不装 uvicorn[standard] 的 uvloop/httptools 等 C 扩展
            // - pydantic 锁 1.10（纯 Python wheel，不依赖 Rust 的 pydantic-core），fastapi 选支持 pydantic v1 的版本
            install("fastapi==0.115.12")
            install("pydantic==1.10.24")
            install("uvicorn==0.58.0")
            install("python-dotenv==1.1.0")
        }
    }
    sourceSets {
        getByName("main") {
            // Android 专属入口（android_main.py / android_bridge.py）
            srcDir("src/main/python")
            // 桌面端后端源码（src/ 下的 .py，经 syncPythonSources 过滤）
            srcDir(layout.buildDirectory.dir("generated/python/src").get().asFile)
        }
    }
}
