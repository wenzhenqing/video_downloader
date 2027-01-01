"""为 Android release 包准备签名密钥。

由 `make apk-release` 在打包前调用：
- 已存在 android/key.properties 时什么都不做（使用你自己的签名配置）；
- 否则用 JDK 的 keytool 生成 android/douyin-release.jks，并把随机密码写入
  android/key.properties。

两者都已加入 .gitignore，不会提交到仓库。请务必备份：
密钥或密码丢失后，已安装的用户将无法覆盖升级（只能卸载重装）。
"""

import os
import secrets
import shutil
import string
import subprocess
import sys
from pathlib import Path

ANDROID_DIR = Path(__file__).resolve().parent
KEYSTORE_NAME = "douyin-release.jks"
KEY_ALIAS = "douyin"
PROPS_FILE = ANDROID_DIR / "key.properties"


def find_keytool() -> Path:
    java_home = os.environ.get("ANDROID_JAVA_HOME") or os.environ.get("JAVA_HOME")
    candidates = []
    if java_home:
        candidates.append(
            Path(java_home) / "bin" / ("keytool.exe" if os.name == "nt" else "keytool")
        )
    found = shutil.which("keytool")
    if found:
        candidates.append(Path(found))

    for candidate in candidates:
        if candidate.exists():
            return candidate

    sys.exit(
        "找不到 keytool：请设置 ANDROID_JAVA_HOME 或 JAVA_HOME 指向 JDK 17，"
        "或把 keytool 加入 PATH"
    )


def random_password(length: int = 24) -> str:
    alphabet = string.ascii_letters + string.digits
    return "".join(secrets.choice(alphabet) for _ in range(length))


def main() -> None:
    # 允许通过命令行传入 JDK 目录（Makefile 传 ANDROID_JAVA_HOME，跨 cmd / bash 通用）
    if len(sys.argv) > 1 and sys.argv[1]:
        os.environ["ANDROID_JAVA_HOME"] = sys.argv[1]

    if PROPS_FILE.exists():
        return

    keytool = find_keytool()
    password = random_password()
    keystore = ANDROID_DIR / KEYSTORE_NAME

    subprocess.run(
        [
            str(keytool),
            "-genkeypair",
            "-v",
            "-keystore",
            str(keystore),
            "-alias",
            KEY_ALIAS,
            "-keyalg",
            "RSA",
            "-keysize",
            "2048",
            "-validity",
            "10000",
            "-storepass",
            password,
            "-keypass",
            password,
            "-dname",
            "CN=DouyinDownloader, OU=Dev, O=wen, L=Unknown, ST=Unknown, C=CN",
        ],
        check=True,
    )

    PROPS_FILE.write_text(
        "# Android release 签名配置（与密钥库一样不入库，请妥善备份）\n"
        f"storeFile={KEYSTORE_NAME}\n"
        f"storePassword={password}\n"
        f"keyAlias={KEY_ALIAS}\n"
        f"keyPassword={password}\n",
        encoding="utf-8",
    )
    print(
        f"[keystore] 已生成 {keystore.name} 与 {PROPS_FILE.name}；"
        "请备份这两个文件（丢失后无法覆盖升级已安装的版本）"
    )


if __name__ == "__main__":
    main()
