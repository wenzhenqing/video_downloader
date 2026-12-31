"""抖音 HTTP 客户端：Argus 风控签名、通用请求、分享链接解析、视频流代理"""

import hashlib
import json
import logging
import time
import urllib.error
import urllib.parse
import urllib.request
from urllib.parse import quote

from config import (
    DOUYIN_ARGUS_HEADER_VALUE,
    DOUYIN_REFERER,
    DOUYIN_REQUEST_TIMEOUT,
    DOUYIN_USER_AGENT,
    DOUYIN_WEBSIGN_SALT,
)
from tools.cookies import load_cookies, load_cookies_dict

logger = logging.getLogger(__name__)

# ============ 抖音 Argus 风控签名 ============
# 抖音对 /aweme/v1/web/aweme/post/ 与 detail/ 等接口挂了 ArgusSecurityPlugin 风控，
# 需要同时满足三层：
#   1) Cookie 里带 UIFID/UIFID_TEMP，请求头带 uifid 与 x-tt-argus；
#   2) 请求参数里带 x-secsdk-web-signature 签名；
# 该签名是纯函数 md5(f"{uifid}_{timestamp}_{SALT}_{query}")，SALT 为 douyin_web(project-id=34) 专用。


def pick_uifid(cookie_dict):
    """从 Cookie 字典里提取 uifid（按 SDK 读取顺序，第一个非空即用）"""
    for name in ("UIFID", "UIFID_TEMP", "uifid", "uifid_temp"):
        v = cookie_dict.get(name)
        if v:
            return v
    return ""


def sign_secsdk_url(url, params):
    """对受保护的 aweme 接口追加 uifid/timestamp 并生成 x-secsdk-web-signature 签名。

    返回 (最终 URL, 额外请求头字典)。签名覆盖完整 query 字符串。
    """
    uifid = pick_uifid(load_cookies_dict())
    if not uifid:
        # 无 uifid 时无法签名，原样返回（会让上层走原有的 403 报错，便于诊断）
        return url, {}

    stamp = str(int(time.time()))
    pairs = list(params.items())
    # 追加 uifid 与 timestamp 后再计算签名（这两项同样被签名覆盖）
    covered = pairs + [("uifid", uifid), ("timestamp", stamp)]
    signed_query = "&".join(
        "{}={}".format(quote(str(k), safe="*-._"), quote(str(v), safe="*-._"))
        for k, v in covered
    )
    signature = hashlib.md5(
        "{}_{}_{}_{}".format(uifid, stamp, DOUYIN_WEBSIGN_SALT, signed_query).encode()
    ).hexdigest()

    final_url = url + "?" + signed_query + "&x-secsdk-web-signature=" + signature
    extra_headers = {
        "uifid": uifid,
        "x-secsdk-web-signature": signature,
        "x-secsdk-web-expire": stamp,
        "x-tt-argus": DOUYIN_ARGUS_HEADER_VALUE,
    }
    return final_url, extra_headers


def make_request(url, params=None, extra_headers=None, method="GET", data=None, referer=None):
    # 受 Argus 风控保护的接口需追加 secsdk 签名
    signed_headers = {}
    if params and ("/aweme/v1/web/aweme/" in url):
        url, signed_headers = sign_secsdk_url(url, params)
        params = None  # 已并入签名后的 URL，避免二次拼接
    if params:
        url = "{}?{}".format(url, urllib.parse.urlencode(params))
    headers = {
        "User-Agent": DOUYIN_USER_AGENT,
        "Referer": referer or DOUYIN_REFERER,
        "Accept": "application/json, text/plain, */*",
        "Accept-Language": "zh-CN,zh;q=0.9,en;q=0.8",
    }
    cookie_str = load_cookies()
    if cookie_str:
        headers["Cookie"] = cookie_str
    headers.update(signed_headers)
    if extra_headers:
        headers.update(extra_headers)
    body = None
    if data is not None:
        body = urllib.parse.urlencode(data).encode()
        headers["Content-Type"] = "application/x-www-form-urlencoded"
    req = urllib.request.Request(url, data=body, headers=headers, method=method)
    try:
        resp = urllib.request.urlopen(req, timeout=DOUYIN_REQUEST_TIMEOUT)
        text = resp.read().decode("utf-8", errors="replace")
        if not text.strip():
            logger.error("API returned empty data: {}".format(url))
            raise Exception("API 返回空数据，可能是未登录或被限制访问")
        try:
            return json.loads(text)
        except json.JSONDecodeError as je:
            logger.error("JSON parse failed - received: {}".format(text[:500]))
            logger.error("JSON error: {}".format(str(je)))
            raise Exception("API 返回了非 JSON 数据，可能是登录页面或被拦截。请重新扫码登录")
    except urllib.error.HTTPError as e:
        body = e.read().decode("utf-8", errors="replace") if e.fp else ""
        logger.error("HTTP ERROR {} - {} - {}".format(e.code, url, body[:300]))
        raise Exception("HTTP 错误 {}: {}".format(e.code, body[:200] if body else "无响应体"))
    except Exception as e:
        if "JSON" not in str(e) and "空数据" not in str(e):
            logger.error("Request error: {} - {}".format(url, str(e)))
        raise


def resolve_share_url(share_url):
    if "douyin.com/user/" in share_url:
        return share_url
    headers = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36"}
    req = urllib.request.Request(share_url, headers=headers)
    try:
        resp = urllib.request.urlopen(req, timeout=15)
        return resp.geturl()
    except Exception:
        return share_url


def open_upstream_stream(url, range_header=None):
    """打开抖音视频流（供播放代理透传，支持 Range）"""
    headers = {
        "User-Agent": DOUYIN_USER_AGENT,
        "Referer": DOUYIN_REFERER,
        "Accept": "*/*",
    }
    cookie_str = load_cookies()
    if cookie_str:
        headers["Cookie"] = cookie_str
    if range_header:
        headers["Range"] = range_header
    req = urllib.request.Request(url, headers=headers)
    return urllib.request.urlopen(req, timeout=20)
